import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FixedAssetsService } from './fixed-assets.service';

describe('FixedAssetsService', () => {
  const companyId = '5eecf1f8-a90e-4e8f-a01b-6eaa7a7c8e20';
  const userId = 'e56fd2ab-26a6-45f1-b13f-c54dd8cc5a0e';
  const assetId = '0b5c53e2-9338-4dcf-aa3b-11c1a8da4f42';
  const asset = {
    id: assetId,
    companyId,
    assetNumber: 'MAT-001',
    name: 'Ordinateur',
    category: 'Informatique',
    serialNumber: null,
    acquiredAt: new Date('2025-01-15T00:00:00.000Z'),
    inServiceAt: new Date('2025-01-15T00:00:00.000Z'),
    acquisitionCost: '1200.00',
    residualValue: '200.00',
    usefulLifeMonths: 10,
    currency: 'USD',
    status: 'ACTIVE',
    assignedTo: null,
    location: null,
    notes: null,
    quantity: 1,
    originalQuantity: 1,
    movements: [],
  };
  const transaction = {
    $queryRaw: jest.fn(),
    fixedAsset: {
      create: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    fixedAssetMovement: {
      create: jest.fn(),
      findFirst: jest.fn(),
    },
    auditLog: { create: jest.fn() },
  };
  const prisma = {
    company: { findUnique: jest.fn() },
    fixedAsset: { findMany: jest.fn(), findFirst: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: FixedAssetsService;

  describe('permanent removals of intake rows', () => {
    const sourceId = 'ab3cb54a-4a6a-421f-94ce-540262ec9ae3';
    const code = 'CTRS-INV-2026-01-004';
    const setup = () => {
      const stored = new Set<string>();
      const db = {
        company: { findUnique: jest.fn().mockResolvedValue({ legalName: 'Cabinet Transparency', tradeName: null }) },
        archiveDocument: { findFirst: jest.fn().mockResolvedValue({ originalName: 'FICHE DES IMMO.xlsx', title: 'Inventaire' }) },
        $executeRaw: jest.fn(async (_sql, company: string, source: string, key: string) => {
          stored.add(JSON.stringify([company, source, key])); return 1;
        }),
        $queryRaw: jest.fn(async (_sql, company: string, source: string) =>
          [...stored].map(entry => JSON.parse(entry) as string[])
            .filter(([c, s]) => c === company && s === source).map(([, , key]) => ({ code: key }))),
        fixedAsset: { delete: jest.fn() },
      };
      return { db, subject: new FixedAssetsService(db as never, {} as never) };
    };

    it('stores one exclusion for the company and source and reads it in a fresh session', async () => {
      const { db, subject } = setup();
      await expect(subject.intakeRemovals(companyId, sourceId)).resolves.toEqual([]);
      await expect(subject.removeIntakeRow(companyId, sourceId, code)).resolves.toEqual({ code, removed: true });
      await subject.removeIntakeRow(companyId, sourceId, code);
      const fresh = new FixedAssetsService(db as never, {} as never);
      await expect(fresh.intakeRemovals(companyId, sourceId)).resolves.toEqual([code]);
      await expect(fresh.intakeRemovals(companyId, assetId)).resolves.toEqual([]);
      expect(db.archiveDocument.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: sourceId, companyId, deletedAt: null } }));
      expect(db.$executeRaw).toHaveBeenCalledWith(expect.any(Array), companyId, sourceId, code);
      expect(db.fixedAsset.delete).not.toHaveBeenCalled();
    });

    it('rejects landlord codes, out-of-scope archives and other companies', async () => {
      const { db, subject } = setup();
      await expect(subject.removeIntakeRow(companyId, sourceId, 'CTRS-BAIL-2026-01-004')).rejects.toMatchObject({ status: 400 });
      db.archiveDocument.findFirst.mockResolvedValueOnce(null);
      await expect(subject.removeIntakeRow(companyId, sourceId, code)).rejects.toMatchObject({ status: 404 });
      db.company.findUnique.mockResolvedValueOnce({ legalName: 'Autre cabinet', tradeName: null });
      await expect(subject.removeIntakeRow(companyId, sourceId, code)).rejects.toMatchObject({ status: 404 });
      expect(db.$executeRaw).not.toHaveBeenCalled();
    });
  });

  describe('office responsible directory', () => {
    it('writes only one normalized office setting for Cabinet Transparency', async () => {
      const sql = jest.fn().mockResolvedValue(1);
      const offices = jest.fn().mockResolvedValue([{ location: 'Bureau AG' }, { location: 'Reception' }]);
      const db = {
        company: { findUnique: jest.fn().mockResolvedValue({ legalName: 'Cabinet Transparency', tradeName: null }) },
        fixedAsset: { findMany: offices },
        $executeRaw: sql,
      };
      const subject = new FixedAssetsService(db as never, {} as never);
      await expect(subject.setOfficeResponsible(companyId, ' Bureau   AG ', ' Alex  Exemple '))
        .resolves.toEqual({ officeKey: 'bureau ag', name: 'Alex Exemple' });
      expect(offices).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ companyId }) }));
      expect(sql).toHaveBeenCalledTimes(1);
      expect(sql).toHaveBeenCalledWith(expect.any(Array), companyId, 'bureau ag', 'Alex Exemple');
      await expect(subject.setOfficeResponsible(companyId, 'Bureau absent', 'Autre')).rejects.toMatchObject({ status: 404 });
      expect(sql).toHaveBeenCalledTimes(1);
    });

    it('rejects other companies without reading or writing their office register', async () => {
      const sql = jest.fn();
      const offices = jest.fn();
      const db = {
        company: { findUnique: jest.fn().mockResolvedValue({ legalName: 'COSEA', tradeName: null }) },
        fixedAsset: { findMany: offices },
        $executeRaw: sql,
      };
      const subject = new FixedAssetsService(db as never, {} as never);
      await expect(subject.officeResponsibles(companyId)).resolves.toEqual([]);
      await expect(subject.setOfficeResponsible(companyId, 'Bureau AG', 'Alex')).rejects.toBeInstanceOf(BadRequestException);
      expect(sql).not.toHaveBeenCalled();
      expect(offices).not.toHaveBeenCalled();
    });

    it('records the shared name as part of a single material creation', async () => {
      const sql = jest.fn().mockResolvedValue(1);
      const findCompany = jest.fn().mockResolvedValue({ legalName: 'Cabinet Transparency', tradeName: null });
      const tx = { ...transaction, $executeRaw: sql };
      const db = { ...prisma, company: { findUnique: findCompany }, $transaction: (fn: (inner: typeof tx) => unknown) => fn(tx) };
      const subject = new FixedAssetsService(db as never, {} as never);
      await expect(subject.create({
        name: 'Imprimante', category: '2443', location: 'Bureau AG', locationCode: '14',
        acquiredAt: '2025-01-15', inServiceAt: '2025-01-15', acquisitionCost: '0', residualValue: '0',
        usefulLifeMonths: 60, quantity: 1, currency: 'USD', officeResponsibleName: 'Alex Exemple',
      }, companyId, userId)).resolves.toMatchObject({ location: 'Bureau AG' });
      expect(transaction.fixedAsset.create).toHaveBeenCalledTimes(1);
      expect(transaction.fixedAsset.updateMany).not.toHaveBeenCalled();
      expect(sql).toHaveBeenCalledWith(expect.any(Array), companyId, 'bureau ag', 'Alex Exemple');
    });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.company.findUnique.mockReset().mockResolvedValue({ legalName: "Autre société", tradeName: null });
    prisma.$transaction.mockImplementation(
      (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );
    transaction.$queryRaw.mockReset().mockResolvedValue([{ lastNumber: 1 }]);
    transaction.fixedAsset.create.mockImplementation(async ({ data }) => ({ ...asset, ...data }));
    transaction.fixedAsset.findFirst.mockResolvedValue(asset);
    transaction.fixedAsset.updateMany.mockResolvedValue({ count: 1 });
    transaction.fixedAssetMovement.create.mockResolvedValue({
      id: 'movement-id',
      movementType: 'ASSIGNMENT',
    });
    transaction.fixedAssetMovement.findFirst.mockResolvedValue(null);
    transaction.auditLog.create.mockResolvedValue({});
    service = new FixedAssetsService(prisma as never, {} as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('does not relabel a historical amount as USD without a fresh entry', async () => {
    prisma.fixedAsset.findFirst.mockResolvedValue({
      ...asset, currency: 'CDF', acquisitionCost: new Prisma.Decimal('120000'), residualValue: new Prisma.Decimal('1000'),
    });
    await expect(service.update(assetId, { currency: 'USD' }, companyId, userId)).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.fixedAsset.update).not.toHaveBeenCalled();
  });

  it('records an explicitly entered USD cost without converting the historical amount', async () => {
    prisma.fixedAsset.findFirst.mockResolvedValue({
      ...asset, currency: 'CDF', acquisitionCost: new Prisma.Decimal('120000'), residualValue: new Prisma.Decimal('1000'),
    });
    transaction.fixedAsset.update.mockResolvedValue({ ...asset, currency: 'USD' });
    await service.update(assetId, { currency: 'USD', acquisitionCost: '85.75', residualValue: '0' }, companyId, userId);
    expect(transaction.fixedAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ currency: 'USD', acquisitionCost: new Prisma.Decimal('85.75'), residualValue: new Prisma.Decimal('0') }),
    }));
    expect(transaction.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ details: expect.objectContaining({
        before: expect.objectContaining({ currency: 'CDF', acquisitionCost: '120000' }),
        after: expect.objectContaining({ currency: 'USD', acquisitionCost: '85.75' }),
      }) }),
    }));
  });

  it('scopes the register by company and calculates capped linear depreciation', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-07-15T12:00:00.000Z'));
    prisma.fixedAsset.findMany.mockResolvedValue([asset]);

    const result = await service.list(companyId);

    expect(prisma.fixedAsset.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId } }),
    );
    expect(result[0].accumulatedDepreciation.toString()).toBe('600');
    expect(result[0].netBookValue.toString()).toBe('600');
    jest.useRealTimers();
  });

  it('starts indicative depreciation on the in-service date', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2025-07-15T12:00:00.000Z'));
    prisma.fixedAsset.findMany.mockResolvedValue([
      { ...asset, inServiceAt: new Date('2025-02-15T00:00:00.000Z') },
    ]);

    const result = await service.list(companyId);

    expect(result[0].accumulatedDepreciation.toString()).toBe('500');
    expect(result[0].netBookValue.toString()).toBe('700');
  });


  it('generates the CTRS code using the local, account and padded initial quantity', async () => {
    prisma.company.findUnique.mockResolvedValue({ legalName: 'Cabinet Transparency SARL', tradeName: null });
    const dto = {
      assetNumber: 'MANUAL-IGNORED', name: 'Imprimante', category: '2443 - Imprimantes', locationCode: '014',
      acquiredAt: '2025-01-15', inServiceAt: '2025-01-15', acquisitionCost: '0', residualValue: '0',
      usefulLifeMonths: 60, quantity: 3, currency: 'USD' as const,
    };
    await service.create(dto, companyId, userId);
    expect(transaction.fixedAsset.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ companyId, assetNumber: 'CTRS/01/014/2443/03', registryNumber: 1 }),
    }));
    await expect(service.create({ ...dto, locationCode: undefined }, companyId, userId)).rejects.toThrow('numéro de local');
    expect(transaction.fixedAsset.create).toHaveBeenCalledTimes(1);
  });

  it('assigns separate registration numbers to two goods with the same manual code', async () => {
    transaction.$queryRaw.mockResolvedValueOnce([{ lastNumber: 1 }]).mockResolvedValueOnce([{ lastNumber: 2 }]);
    const dto = {
      assetNumber: 'MAT-SHARED', name: 'Chaise', category: 'Mobilier',
      acquiredAt: '2025-01-15', inServiceAt: '2025-01-15',
      acquisitionCost: '0', residualValue: '0', usefulLifeMonths: 60, currency: 'USD' as const,
    };
    await service.create(dto, companyId, userId);
    await service.create({ ...dto, name: 'Autre chaise' }, companyId, userId);
    expect(transaction.fixedAsset.create).toHaveBeenNthCalledWith(1,
      { data: expect.objectContaining({ companyId, assetNumber: dto.assetNumber, registryNumber: 1 }) });
    expect(transaction.fixedAsset.create).toHaveBeenNthCalledWith(2,
      { data: expect.objectContaining({ companyId, assetNumber: dto.assetNumber, registryNumber: 2 }) });
    expect(transaction.$queryRaw.mock.calls.every((args) => args[1] === companyId)).toBe(true);
  });

  it('records an asset with zero acquisition cost and zero residual value', async () => {
    await service.create({
      assetNumber: 'MAT-ZERO',
      name: 'Materiel',
      category: 'Informatique',
      acquiredAt: '2025-01-15',
      inServiceAt: '2025-01-15',
      acquisitionCost: '0',
      residualValue: '0',
      usefulLifeMonths: 60,
      currency: 'USD',
    }, companyId, userId);
    expect(transaction.fixedAsset.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({
        acquisitionCost: new Prisma.Decimal(0),
        residualValue: new Prisma.Decimal(0),
      }) }),
    );
  });

  it('rejects a residual value greater than acquisition cost', async () => {
    await expect(
      service.create(
        {
          assetNumber: 'MAT-002',
          name: 'Écran',
          category: 'Informatique',
          acquiredAt: '2025-01-01',
          inServiceAt: '2025-01-01',
          acquisitionCost: '100.00',
          residualValue: '120.00',
          usefulLifeMonths: 60,
          currency: 'CDF',
        },
        companyId,
        userId,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('records asset creation and its initial movement in the company audit trail', async () => {
    await service.create(
      {
        assetNumber: 'MAT-001',
        name: 'Ordinateur',
        category: 'Informatique',
        acquiredAt: '2025-01-15',
        inServiceAt: '2025-01-15',
        acquisitionCost: '1200.00',
        residualValue: '200.00',
        usefulLifeMonths: 60,
        currency: 'USD',
      },
      companyId,
      userId,
    );

    expect(transaction.fixedAsset.create).toHaveBeenCalledWith({
      data: {
        companyId,
        assetNumber: 'MAT-001',
        registryNumber: 1,
        name: 'Ordinateur',
        category: 'Informatique',
        serialNumber: null,
        acquisitionYearOnly: null,
        acquiredAt: new Date('2025-01-15T00:00:00.000Z'),
        inServiceAt: new Date('2025-01-15T00:00:00.000Z'),
        acquisitionCost: new Prisma.Decimal('1200.00'),
        residualValue: new Prisma.Decimal('200.00'),
        quantity: 1,
        originalQuantity: 1,
        photoData: null,
        photoMimeType: null,
        photoSize: null,
        usefulLifeMonths: 60,
        currency: 'USD',
        assignedTo: null,
        location: null,
        locationCode: null,
        physicalCondition: null,
        notes: null,
      },
    });
    expect(transaction.fixedAssetMovement.create).toHaveBeenCalledWith({
      data: {
        companyId,
        assetId,
        movementType: 'ACQUISITION',
        movementDate: new Date('2025-01-15T00:00:00.000Z'),
        toAssignee: null,
        toLocation: null,
        description: 'Enregistrement initial du bien.',
      },
    });
    expect(transaction.auditLog.create).toHaveBeenCalledWith({
      data: {
        companyId,
        userId,
        action: 'FIXED_ASSET_CREATED',
        details: {
          assetId,
          assetNumber: 'MAT-001',
          registryNumber: 1,
          acquisitionCost: '1200',
          currency: 'USD',
          quantity: 1,
          photoAdded: false,
        },
      },
    });
  });

  it.each([[1, 4, "QUANTITY_INCREASE", 3], [4, 2, "QUANTITY_DECREASE", -2]] as const)(
    'adjusts quantity from %s to %s and records its movement', async (before, after, kind, delta) => {
      prisma.fixedAsset.findFirst.mockResolvedValue({ ...asset, quantity: before, acquisitionCost: new Prisma.Decimal(asset.acquisitionCost), residualValue: new Prisma.Decimal(asset.residualValue) });
      transaction.fixedAsset.update.mockResolvedValue({ ...asset, quantity: after });
      await service.update(assetId, { quantity: after, expectedQuantity: before }, companyId, userId);
      const update = transaction.fixedAsset.update.mock.calls[0][0];
      expect(update.where).toEqual(expect.objectContaining({ companyId, quantity: before }));
      expect(update.data.quantity).toBe(after);
      expect(update.data.originalQuantity).toBeUndefined();
      expect(transaction.fixedAssetMovement.create).toHaveBeenCalledWith({ data: expect.objectContaining({ companyId, assetId, movementType: kind, quantityDelta: delta }) });
    },
  );

  it('recalculates only the edited CTRS asset using its updated local, account and quantity', async () => {
    prisma.company.findUnique.mockResolvedValue({ legalName: 'Cabinet Transparency SARL', tradeName: null });
    prisma.fixedAsset.findFirst.mockResolvedValue({
      ...asset, assetNumber: 'CTRS/01/14/2443/01', locationCode: '14',
      acquisitionCost: new Prisma.Decimal(asset.acquisitionCost), residualValue: new Prisma.Decimal(asset.residualValue),
    });
    transaction.fixedAsset.update.mockResolvedValue({ ...asset, assetNumber: 'CTRS/01/15/2442/03', quantity: 3 });
    await service.update(assetId, {
      locationCode: '15', category: '2442 - Ordinateurs portables', quantity: 3, expectedQuantity: 1,
      assetNumber: 'MANUAL-IGNORED',
    }, companyId, userId);
    expect(transaction.fixedAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: assetId, companyId, quantity: 1 }),
      data: expect.objectContaining({ assetNumber: 'CTRS/01/15/2442/03', quantity: 3 }),
    }));
    expect(transaction.fixedAssetMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ companyId, assetId, quantityDelta: 2 }),
    });
  });

  it('keeps the legacy CTRS code when the local or account is missing', async () => {
    prisma.company.findUnique.mockResolvedValue({ legalName: 'Cabinet Transparency', tradeName: null });
    prisma.fixedAsset.findFirst.mockResolvedValue({
      ...asset, assetNumber: 'LEGACY-1', locationCode: null,
      acquisitionCost: new Prisma.Decimal(asset.acquisitionCost), residualValue: new Prisma.Decimal(asset.residualValue),
    });
    transaction.fixedAsset.update.mockResolvedValue({ ...asset, assetNumber: 'LEGACY-1' });
    await service.update(assetId, { category: 'Ancien matériel', name: 'Ancien bien' }, companyId, userId);
    expect(transaction.fixedAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ assetNumber: 'LEGACY-1' }),
    }));
    expect(transaction.fixedAssetMovement.create).not.toHaveBeenCalled();
  });

  it('rejects changing a quantity that has moved since the form opened', async () => {
    prisma.fixedAsset.findFirst.mockResolvedValue({ ...asset, quantity: 5 });
    await expect(service.update(assetId, { quantity: 4, expectedQuantity: 1 }, companyId, userId)).rejects.toThrow('La quantité a changé');
    expect(transaction.fixedAsset.update).not.toHaveBeenCalled();
  });

  it('records an assignment and rejects moves for assets outside the company', async () => {
    await service.addMovement(
      assetId,
      { movementType: 'ASSIGNMENT', assignedTo: 'Aline' },
      companyId,
      userId,
    );
    expect(transaction.fixedAsset.updateMany).toHaveBeenCalledWith({
      where: { id: assetId, companyId, quantity: 1, status: { not: 'DISPOSED' } },
      data: { assignedTo: 'Aline', location: null, status: 'ACTIVE', quantity: 1 },
    });

    transaction.fixedAsset.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.addMovement(
        assetId,
        { movementType: 'ASSIGNMENT', assignedTo: 'Aline' },
        companyId,
        userId,
      ),
    ).rejects.toThrow('Bien patrimonial introuvable.');
  });
});
