import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildCtrsAssetCode, usesCtrsAssetCode } from './asset-code';
import { parseCalendarDate } from '../calendar-date';
import { acquisitionConfirmedBy, resolveAssetAcquisition } from './acquisition-year';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateFixedAssetInventoryDto,
  CreateFixedAssetDto,
  CreateFixedAssetMovementDto,
  SendFixedAssetReportDto,
  UpdateFixedAssetDto,
} from './fixed-assets.dto';

function elapsedMonths(acquiredAt: Date, asOf: Date): number {
  let months =
    (asOf.getUTCFullYear() - acquiredAt.getUTCFullYear()) * 12 +
    asOf.getUTCMonth() -
    acquiredAt.getUTCMonth();
  if (asOf.getUTCDate() < acquiredAt.getUTCDate()) months -= 1;
  return Math.max(months, 0);
}

@Injectable()
export class FixedAssetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  listInventories(companyId: string) {
    return this.prisma.fixedAssetInventory.findMany({
      where: { companyId },
      orderBy: [{ year: 'desc' }, { createdAt: 'desc' }],
    });
  }

  listInventoryArchives(companyId: string) {
    return this.prisma.fixedAssetInventory.findMany({
      where: { companyId },
      orderBy: { year: 'desc' },
      select: { id: true, year: true, inventoryDate: true, site: true, itemCount: true, createdAt: true },
    });
  }

  async closeInventory(
    dto: CreateFixedAssetInventoryDto,
    companyId: string,
    userId: string,
    userName: string,
  ) {
    const inventoryDate = parseCalendarDate(dto.inventoryDate.slice(0, 10));
    if (!inventoryDate || inventoryDate.getUTCFullYear() !== dto.year) {
      throw new BadRequestException(
        'La date d’inventaire doit appartenir à l’année sélectionnée.',
      );
    }
    if (inventoryDate.getTime() > Date.now()) {
      throw new BadRequestException('La date d’inventaire ne peut pas être dans le futur.');
    }

    const endOfInventoryDate = new Date(inventoryDate);
    endOfInventoryDate.setUTCHours(23, 59, 59, 999);
    const submittedItems = new Map(dto.items.map((item) => [item.assetId, item]));
    if (submittedItems.size !== dto.items.length) {
      throw new BadRequestException(
        'Chaque immobilisation doit apparaître une seule fois dans la fiche.',
      );
    }

    const candidates = await this.prisma.fixedAsset.findMany({
      where: { companyId, acquiredAt: { lte: endOfInventoryDate } },
      orderBy: [{ location: 'asc' }, { category: 'asc' }, { name: 'asc' }],
    });
    const assets = candidates.filter(asset => acquisitionConfirmedBy(asset, endOfInventoryDate));
    if (!assets.length) {
      throw new BadRequestException(
        'Aucune immobilisation enregistrée à cette date. Ajoutez les biens au registre avant la clôture.',
      );
    }
    if (
      assets.length !== submittedItems.size ||
      assets.some((asset) => !submittedItems.has(asset.id))
    ) {
      throw new ConflictException(
        'Le registre a changé pendant la préparation. Actualisez la fiche et vérifiez toutes les immobilisations.',
      );
    }

    const conditionLabels = {
      TB: 'Très bon',
      B: 'Bon',
      MR: 'Mauvais · à réparer',
      MD: 'Mauvais · à déclasser',
    } as const;
    const snapshot = assets.map((asset) => {
      const item = submittedItems.get(asset.id)!;
      return {
        assetId: asset.id,
        assetNumber: asset.assetNumber,
        name: asset.name,
        category: asset.category,
        serialNumber: asset.serialNumber,
        quantity: item.quantity,
        acquiredAt: asset.acquisitionYearOnly ? null : asset.acquiredAt.toISOString(),
        acquisitionYear: asset.acquiredAt.getUTCFullYear(),
        condition: item.condition,
        conditionLabel: conditionLabels[item.condition],
        value: new Prisma.Decimal(asset.acquisitionCost).toString(),
        currency: asset.currency,
        assignedTo: asset.assignedTo,
        location: item.location?.trim() || asset.location || 'Local à préciser',
        locationCode: !item.location?.trim() || item.location.trim().toLocaleLowerCase('fr') === asset.location?.trim().toLocaleLowerCase('fr') ? asset.locationCode : null,
        observation: item.observation?.trim() || '',
      };
    });

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const inventory = await transaction.fixedAssetInventory.create({
          data: {
            companyId,
            year: dto.year,
            inventoryDate,
            site: dto.site.trim(),
            note: dto.note?.trim() || null,
            itemCount: snapshot.length,
            items: snapshot as Prisma.InputJsonValue,
            createdById: userId,
            createdByName: userName.trim() || 'Utilisateur connecté',
          },
        });
        await transaction.auditLog.create({
          data: {
            companyId,
            userId,
            action: 'FIXED_ASSET_INVENTORY_CLOSED',
            details: {
              inventoryId: inventory.id,
              year: dto.year,
              inventoryDate: inventoryDate.toISOString(),
              itemCount: snapshot.length,
            },
          },
        });
        return inventory;
      });
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          `L’inventaire des immobilisations ${dto.year} est déjà clôturé pour cette société.`,
        );
      }
      throw error;
    }
  }

  async periodReport(period: string, companyId: string) {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period ?? '');
    if (!match) throw new BadRequestException('La période doit être au format AAAA-MM.');
    const year = Number(match[1]);
    const month = Number(match[2]);
    const start = new Date(Date.UTC(year, month - 1, 1));
    const todayParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Kinshasa',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const todayValues = Object.fromEntries(
      todayParts.map(({ type, value }) => [type, value]),
    );
    const currentYear = Number(todayValues.year);
    const currentMonth = Number(todayValues.month);
    const currentDay = Number(todayValues.day);
    if (year > currentYear || (year === currentYear && month > currentMonth)) {
      throw new BadRequestException('Un état patrimonial ne peut pas être préparé pour une période future.');
    }
    const end = year === currentYear && month === currentMonth
      ? new Date(Date.UTC(year, month - 1, currentDay, 23, 59, 59, 999))
      : new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    const assets = await this.prisma.fixedAsset.findMany({
      where: { companyId, acquiredAt: { lte: end } },
      include: {
        movements: {
          where: { movementDate: { lte: end } },
          orderBy: [{ movementDate: 'asc' }, { createdAt: 'asc' }],
        },
      },
      orderBy: [{ assetNumber: 'asc' }],
    });

    const rows = assets.filter(asset => acquisitionConfirmedBy(asset, end) || (asset.acquisitionYearOnly && asset.movements.some(movement => movement.movementType !== 'ACQUISITION'))).map((asset) => {
      let status = 'ACTIVE';
      let assignedTo: string | null = null;
      let location: string | null = null;
      for (const movement of asset.movements) {
        if (movement.movementType === 'ACQUISITION') {
          assignedTo = movement.toAssignee;
          location = movement.toLocation;
        } else if (movement.movementType === 'ASSIGNMENT') {
          assignedTo = movement.toAssignee;
        } else if (movement.movementType === 'TRANSFER') {
          location = movement.toLocation;
        } else if (movement.movementType === 'MAINTENANCE') {
          status = 'MAINTENANCE';
        } else if (movement.movementType === 'RETURN') {
          status = 'ACTIVE';
        } else if (movement.movementType === 'DISPOSAL') {
          status = 'DISPOSED';
        }
      }
      const depreciableAmount = new Prisma.Decimal(asset.acquisitionCost).sub(
        asset.residualValue,
      );
      const quantity = asset.originalQuantity + asset.movements.reduce(
        (count, movement) => count + (movement.quantityDelta ?? 0), 0,
      );
      const months = Math.min(
        elapsedMonths(asset.inServiceAt, end),
        asset.usefulLifeMonths,
      );
      const accumulatedDepreciation = depreciableAmount
        .mul(months)
        .div(asset.usefulLifeMonths)
        .toDecimalPlaces(2);
      const netBookValue = new Prisma.Decimal(asset.acquisitionCost)
        .sub(accumulatedDepreciation)
        .toDecimalPlaces(2);
      return {
        id: asset.id,
        assetNumber: asset.assetNumber,
        name: asset.name,
        category: asset.category,
        serialNumber: asset.serialNumber,
        acquiredAt: asset.acquiredAt,
        acquisitionYearOnly: asset.acquisitionYearOnly,
        inServiceAt: asset.inServiceAt,
        usefulLifeMonths: asset.usefulLifeMonths,
        originalQuantity: asset.originalQuantity,
        quantity,
        acquisitionCost: asset.acquisitionCost,
        currency: asset.currency,
        status,
        assignedTo,
        location,
        accumulatedDepreciation,
        netBookValue,
        notes: asset.notes,
        movements: asset.movements,
      };
    });

    const movements = rows.flatMap((asset) =>
      asset.movements
        .filter((movement) => !(asset.acquisitionYearOnly && movement.movementType === 'ACQUISITION') && movement.movementDate >= start && movement.movementDate <= end)
        .map((movement) => ({
          id: movement.id,
          assetNumber: asset.assetNumber,
          assetName: asset.name,
          type: movement.movementType,
          date: movement.movementDate,
          description: movement.description,
        })),
    );
    const retainedRows = rows.filter((asset) => asset.status !== 'DISPOSED');
    const totals = retainedRows.reduce<Record<string, { acquisitionCost: string; netBookValue: string }>>(
      (result, asset) => {
        const current = result[asset.currency] ?? {
          acquisitionCost: new Prisma.Decimal(0).toString(),
          netBookValue: new Prisma.Decimal(0).toString(),
        };
        result[asset.currency] = {
          acquisitionCost: new Prisma.Decimal(current.acquisitionCost)
            .add(asset.acquisitionCost).toString(),
          netBookValue: new Prisma.Decimal(current.netBookValue)
            .add(asset.netBookValue).toString(),
        };
        return result;
      },
      {},
    );

    return {
      period,
      from: start,
      through: end,
      total: rows.length,
      active: rows.filter((asset) => asset.status === 'ACTIVE').length,
      maintenance: rows.filter((asset) => asset.status === 'MAINTENANCE').length,
      disposed: rows.filter((asset) => asset.status === 'DISPOSED').length,
      movementCount: movements.length,
      movements,
      totals,
      assets: rows.map((asset) => {
        const { movements: assetMovements, ...summary } = asset;
        void assetMovements;
        return summary;
      }),
    };
  }

  async sendPeriodReport(
    dto: SendFixedAssetReportDto,
    companyId: string,
    userId: string,
    senderName: string,
  ) {
    const note = dto.note.trim();
    if (!note) throw new BadRequestException('Ajoutez une note à transmettre au Gérant.');
    const report = await this.periodReport(dto.period, companyId);
    return this.notifications.sendAssetReportToManagingPartner(
      companyId,
      userId,
      senderName,
      report,
      note,
    );
  }

  private async requireIntakeSource(companyId: string, sourceId: string) {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId }, select: { tradeName: true, legalName: true },
    });
    if (!usesCtrsAssetCode(company)) throw new NotFoundException('Relevé patrimonial introuvable.');
    const source = await this.prisma.archiveDocument.findFirst({
      where: { id: sourceId, companyId, deletedAt: null },
      select: { originalName: true, title: true },
    });
    const normalize = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!source || !/\.xlsx$/i.test(source.originalName) ||
        (!normalize(source.originalName).includes('FICHEDESIMMO') &&
         normalize(source.title) !== 'CABINETTRANSPARENCYMATBUREAU')) {
      throw new NotFoundException('Relevé patrimonial introuvable.');
    }
  }

  async intakeRemovals(companyId: string, sourceId: string) {
    await this.requireIntakeSource(companyId, sourceId);
    const removed = await this.prisma.$queryRaw<{ code: string }[]>`
      SELECT "code" FROM "FixedAssetIntakeRemoval"
      WHERE "companyId" = ${companyId}::uuid AND "sourceId" = ${sourceId}::uuid
    `;
    return removed.map(({ code }) => code);
  }

  async removeIntakeRow(companyId: string, sourceId: string, code: string) {
    if (!/^CTRS-INV-2026-(?:0[1-9]|1[0-9]|2[0-5])-(?!000)[0-9]{3}$/.test(code)) {
      throw new BadRequestException('Cette référence ne correspond pas à une fiche à compléter.');
    }
    await this.requireIntakeSource(companyId, sourceId);
    await this.prisma.$executeRaw`
      INSERT INTO "FixedAssetIntakeRemoval" ("companyId", "sourceId", "code")
      VALUES (${companyId}::uuid, ${sourceId}::uuid, ${code})
      ON CONFLICT ("companyId", "sourceId", "code") DO NOTHING
    `;
    return { code, removed: true };
  }

  private officeKey(location?: string | null) {
    return (location ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr');
  }

  private async writeOfficeResponsible(transaction: Prisma.TransactionClient, companyId: string, location: string | null | undefined, name: string, isCtrs: boolean) {
    const officeKey = this.officeKey(location);
    if (!isCtrs || !officeKey) throw new BadRequestException('Choisissez un local du Cabinet Transparency.');
    const cleanName = name.trim().replace(/\s+/g, ' ') || null;
    await transaction.$executeRaw`
      INSERT INTO "FixedAssetOfficeResponsible" ("companyId", "officeKey", "name")
      VALUES (${companyId}::uuid, ${officeKey}, ${cleanName})
      ON CONFLICT ("companyId", "officeKey") DO UPDATE SET "name" = EXCLUDED."name"
    `;
    return { officeKey, name: cleanName };
  }

  async officeResponsibles(companyId: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { tradeName: true, legalName: true } });
    if (!usesCtrsAssetCode(company)) return [];
    return this.prisma.$queryRaw<{ officeKey: string; name: string | null }[]>`
      SELECT "officeKey", "name" FROM "FixedAssetOfficeResponsible" WHERE "companyId" = ${companyId}::uuid
    `;
  }

  async setOfficeResponsible(companyId: string, location: string, name: string) {
    const company = await this.prisma.company.findUnique({ where: { id: companyId }, select: { tradeName: true, legalName: true } });
    const officeKey = this.officeKey(location);
    if (!usesCtrsAssetCode(company) || !officeKey) throw new BadRequestException('Choisissez un local du Cabinet Transparency.');
    const offices = await this.prisma.fixedAsset.findMany({
      where: { companyId, status: { not: 'DISPOSED' }, location: { not: null } },
      distinct: ['location'],
      select: { location: true },
    });
    if (!offices.some(({ location }) => this.officeKey(location) === officeKey)) throw new NotFoundException('Aucun bien actif dans ce local.');
    return this.writeOfficeResponsible(this.prisma, companyId, location, name, true);
  }

  async list(companyId: string) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { companyId },
      select: {
        id: true, companyId: true, assetNumber: true, registryNumber: true, name: true, category: true,
        serialNumber: true, acquiredAt: true, acquisitionYearOnly: true, inServiceAt: true, acquisitionCost: true,
        residualValue: true, usefulLifeMonths: true, originalQuantity: true, quantity: true,
        currency: true, status: true, assignedTo: true, location: true, locationCode: true, physicalCondition: true, notes: true,
        photoSize: true, createdAt: true, updatedAt: true,
        movements: {
          select: {
            id: true, movementType: true, movementDate: true, fromAssignee: true,
            toAssignee: true, fromLocation: true, toLocation: true, description: true,
            quantityDelta: true,
          },
          orderBy: { movementDate: 'desc' },
          take: 100,
        },
      },
      orderBy: [{ status: 'asc' }, { name: 'asc' }],
    });

    return assets.map((asset) => {
      const depreciableAmount = new Prisma.Decimal(asset.acquisitionCost).sub(
        asset.residualValue,
      );
      const months = Math.min(
        elapsedMonths(asset.inServiceAt, new Date()),
        asset.usefulLifeMonths,
      );
      const accumulatedDepreciation = depreciableAmount
        .mul(months)
        .div(asset.usefulLifeMonths)
        .toDecimalPlaces(2);
      const { photoSize, ...assetDetails } = asset;
      return {
        ...assetDetails,
        hasPhoto: photoSize !== null,
        accumulatedDepreciation,
        netBookValue: new Prisma.Decimal(asset.acquisitionCost)
          .sub(accumulatedDepreciation)
          .toDecimalPlaces(2),
      };
    });
  }

  async create(dto: CreateFixedAssetDto, companyId: string, userId: string) {
    const acquisitionCost = new Prisma.Decimal(dto.acquisitionCost);
    const residualValue = new Prisma.Decimal(dto.residualValue);
    const { acquiredAt, acquisitionYearOnly } = resolveAssetAcquisition(dto);
    const inServiceAt = new Date(dto.inServiceAt);
    if (!dto.name.trim() || !dto.category.trim()) {
      throw new BadRequestException('La désignation et la catégorie du bien sont requises.');
    }
    const company = await this.prisma.company.findUnique({
      where: { id: companyId }, select: { legalName: true, tradeName: true },
    });
    const automatic = usesCtrsAssetCode(company);
    const assetNumber = automatic
      ? buildCtrsAssetCode(dto.locationCode, dto.category, dto.quantity ?? 1)
      : dto.assetNumber?.trim();
    if (!assetNumber) {
      throw new BadRequestException(automatic
        ? 'Renseignez un numéro de local, un compte et une quantité valides pour générer le code du bien.'
        : 'Le code du bien est requis.');
    }
    if (acquisitionCost.lt(0)) {
      throw new BadRequestException(
        'Le coût d’acquisition ne peut pas être négatif.',
      );
    }
    if (residualValue.gt(acquisitionCost)) {
      throw new BadRequestException(
        'La valeur résiduelle ne peut pas dépasser le coût d’acquisition.',
      );
    }
    if (acquiredAt.getTime() > Date.now()) {
      throw new BadRequestException(
        'La date d’acquisition ne peut pas être dans le futur.',
      );
    }
    if (inServiceAt < acquiredAt) {
      throw new BadRequestException('La mise en service ne peut pas précéder l’acquisition.');
    }
    if (inServiceAt.getTime() > Date.now()) {
      throw new BadRequestException('La date de mise en service ne peut pas être dans le futur.');
    }
    if (dto.photoBase64 && !dto.photoMimeType) throw new BadRequestException('Le format de la photo est manquant.');
    let photoData: Uint8Array<ArrayBuffer> | null = null;
    if (dto.photoBase64) {
      const data = Buffer.from(dto.photoBase64, 'base64');
      const isPng = dto.photoMimeType === 'image/png' && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const isJpeg = dto.photoMimeType === 'image/jpeg' && data[0] === 0xff && data[1] === 0xd8 && data[data.length - 2] === 0xff && data[data.length - 1] === 0xd9;
      if (!data.length || data.length > 2 * 1024 * 1024 || data.toString('base64').replace(/=+$/, '') !== dto.photoBase64.replace(/=+$/, '') || (!isPng && !isJpeg)) {
        throw new BadRequestException('Choisissez une photo JPG ou PNG valide de 2 Mo maximum.');
      }
      photoData = new Uint8Array(data);
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const [counter] = await transaction.$queryRaw<{ lastNumber: number }[]>`
          INSERT INTO "FixedAssetRegistryCounter" ("companyId", "lastNumber")
          VALUES (${companyId}::uuid, 1)
          ON CONFLICT ("companyId") DO UPDATE
          SET "lastNumber" = "FixedAssetRegistryCounter"."lastNumber" + 1
          RETURNING "lastNumber"
        `;
        const asset = await transaction.fixedAsset.create({
          data: {
            companyId,
            assetNumber,
            registryNumber: counter.lastNumber,
            name: dto.name.trim(),
            category: dto.category.trim(),
            serialNumber: dto.serialNumber?.trim() || null,
            acquiredAt,
            acquisitionYearOnly,
            inServiceAt,
            acquisitionCost,
            residualValue,
            usefulLifeMonths: dto.usefulLifeMonths,
            originalQuantity: dto.quantity ?? 1,
            quantity: dto.quantity ?? 1,
            currency: dto.currency,
            assignedTo: dto.assignedTo?.trim() || null,
            location: dto.location?.trim() || null,
            locationCode: dto.locationCode?.trim() || null,
            physicalCondition: dto.physicalCondition ?? null,
            notes: dto.notes?.trim() || null,
            photoData,
            photoMimeType: photoData ? dto.photoMimeType! : null,
            photoSize: photoData?.length ?? null,
          },
        });
        await transaction.fixedAssetMovement.create({
          data: {
            companyId,
            assetId: asset.id,
            movementType: 'ACQUISITION',
            movementDate: acquiredAt,
            toAssignee: asset.assignedTo,
            toLocation: asset.location,
            description: 'Enregistrement initial du bien.',
          },
        });
        await transaction.auditLog.create({
          data: {
            companyId,
            userId,
            action: 'FIXED_ASSET_CREATED',
            details: {
              assetId: asset.id,
              assetNumber: asset.assetNumber,
              registryNumber: asset.registryNumber,
              acquisitionCost: acquisitionCost.toString(),
              currency: asset.currency,
              quantity: dto.quantity ?? 1,
              photoAdded: Boolean(photoData),
            },
          },
        });
        if (typeof dto.officeResponsibleName === 'string') {
          await this.writeOfficeResponsible(transaction, companyId, asset.location, dto.officeResponsibleName, automatic);
        }
        return asset;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Impossible d’attribuer le numéro d’enregistrement automatique. Réessayez.',
        );
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateFixedAssetDto, companyId: string, userId: string) {
    const asset = await this.prisma.fixedAsset.findFirst({
      where: { id, companyId }, include: { movements: { orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }] } },
    });
    if (!asset) throw new NotFoundException('Bien patrimonial introuvable.');
    const requestedQuantity = dto.quantity ?? asset.quantity;
    const quantityDelta = requestedQuantity - asset.quantity;
    if (dto.quantity != null && dto.expectedQuantity !== asset.quantity) {
      throw new ConflictException('La quantité a changé. Actualisez la fiche avant de réessayer.');
    }
    if (quantityDelta && asset.status === 'DISPOSED') {
      throw new BadRequestException('La quantité ne peut plus être modifiée après la sortie du patrimoine.');
    }
    const name = dto.name?.trim() ?? asset.name;
    const category = dto.category?.trim() ?? asset.category;
    const location = dto.location === undefined ? asset.location : dto.location?.trim() || null;
    const locationCode = dto.locationCode === undefined
      ? (location !== asset.location ? null : asset.locationCode)
      : dto.locationCode?.trim() || null;
    const recalculateCode = dto.assetNumber !== undefined || dto.category !== undefined ||
      dto.location !== undefined || dto.locationCode !== undefined || dto.quantity !== undefined;
    const company = (recalculateCode || typeof dto.officeResponsibleName === 'string') ? await this.prisma.company.findUnique({
      where: { id: companyId }, select: { legalName: true, tradeName: true },
    }) : null;
    const automaticCode = recalculateCode && usesCtrsAssetCode(company);
    const assetNumber = automaticCode
      ? buildCtrsAssetCode(locationCode, category, requestedQuantity) ?? asset.assetNumber
      : dto.assetNumber?.trim() ?? asset.assetNumber;
    if (!assetNumber || !name || !category) throw new BadRequestException('Le numéro, la désignation et la catégorie sont requis.');
    const { acquiredAt, acquisitionYearOnly, changed: acquisitionChanged } = resolveAssetAcquisition(dto, asset);
    const inServiceAt = dto.inServiceAt ? new Date(dto.inServiceAt) : asset.inServiceAt;
    if (acquiredAt.getTime() > Date.now() || inServiceAt.getTime() > Date.now()) throw new BadRequestException('Les dates du bien ne peuvent pas être dans le futur.');
    if (inServiceAt < acquiredAt) throw new BadRequestException('La mise en service ne peut pas précéder l’acquisition.');
    if (acquisitionChanged && asset.movements.some((movement) => movement.movementType !== 'ACQUISITION')) {
      throw new ConflictException('La date d’acquisition ne peut plus être modifiée après l’enregistrement de mouvements. Corrigez la fiche en conservant cet historique.');
    }
    const currencyChanged = dto.currency !== undefined && dto.currency !== asset.currency;
    if (currencyChanged && (dto.acquisitionCost === undefined || dto.residualValue === undefined)) {
      throw new BadRequestException("Renseignez les deux montants dans la nouvelle devise.");
    }
    const acquisitionCost = dto.acquisitionCost ? new Prisma.Decimal(dto.acquisitionCost) : asset.acquisitionCost;
    const residualValue = dto.residualValue ? new Prisma.Decimal(dto.residualValue) : asset.residualValue;
    if (acquisitionCost.lt(0)) throw new BadRequestException('Le coût d’acquisition ne peut pas être négatif.');
    if (residualValue.gt(acquisitionCost)) throw new BadRequestException('La valeur résiduelle ne peut pas dépasser le coût d’acquisition.');
    if (dto.photoBase64 && !dto.photoMimeType) throw new BadRequestException('Le format de la photo est manquant.');
    let photoData: Uint8Array<ArrayBuffer> | null | undefined;
    if (dto.photoBase64) {
      const data = Buffer.from(dto.photoBase64, 'base64');
      const isPng = dto.photoMimeType === 'image/png' && data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const isJpeg = dto.photoMimeType === 'image/jpeg' && data[0] === 0xff && data[1] === 0xd8 && data[data.length - 2] === 0xff && data[data.length - 1] === 0xd9;
      if (!data.length || data.length > 2 * 1024 * 1024 || data.toString('base64').replace(/=+$/, '') !== dto.photoBase64.replace(/=+$/, '') || (!isPng && !isJpeg)) throw new BadRequestException('Choisissez une photo JPG ou PNG valide de 2 Mo maximum.');
      photoData = new Uint8Array(data);
    } else if (dto.removePhoto) photoData = null;
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.fixedAsset.update({
        where: { id: asset.id, companyId, ...(quantityDelta || automaticCode ? { quantity: asset.quantity } : {}), ...(quantityDelta ? { status: { not: "DISPOSED" } } : {}) },
        data: {
          assetNumber, name, category,
          ...(quantityDelta ? { quantity: requestedQuantity } : {}),
          serialNumber: dto.serialNumber === undefined ? asset.serialNumber : dto.serialNumber?.trim() || null,
          acquiredAt, acquisitionYearOnly, inServiceAt, acquisitionCost, residualValue,
          usefulLifeMonths: dto.usefulLifeMonths ?? asset.usefulLifeMonths,
          currency: dto.currency ?? asset.currency,
          assignedTo: dto.assignedTo === undefined ? asset.assignedTo : dto.assignedTo?.trim() || null,
          location,
          locationCode,
          physicalCondition: dto.physicalCondition === undefined ? asset.physicalCondition : dto.physicalCondition,
          notes: dto.notes === undefined ? asset.notes : dto.notes?.trim() || null,
          ...(photoData !== undefined ? { photoData, photoMimeType: photoData ? dto.photoMimeType! : null, photoSize: photoData?.length ?? null } : {}),
        },
        select: { id: true, assetNumber: true, name: true, category: true, photoSize: true, quantity: true },
      }).catch((error: unknown) => {
        if ((quantityDelta || automaticCode) && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
          throw new ConflictException("La quantité ou l’état du bien a changé. Actualisez la fiche.");
        }
        throw error;
      });
      if (acquisitionChanged) await transaction.fixedAssetMovement.updateMany({ where: { companyId, assetId: asset.id, movementType: 'ACQUISITION' }, data: { movementDate: acquiredAt } });
      const quantityMovement = quantityDelta ? await transaction.fixedAssetMovement.create({
        data: {
          companyId, assetId: asset.id,
          movementType: quantityDelta > 0 ? 'QUANTITY_INCREASE' : 'QUANTITY_DECREASE',
          movementDate: new Date(),
          fromAssignee: asset.assignedTo,
          toAssignee: dto.assignedTo === undefined ? asset.assignedTo : dto.assignedTo?.trim() || null,
          fromLocation: asset.location,
          toLocation: dto.location === undefined ? asset.location : dto.location?.trim() || null,
          description: 'Ajustement depuis la fiche du bien.',
          quantityDelta,
        },
      }) : null;
      await transaction.auditLog.create({
        data: {
          companyId, userId, action: 'FIXED_ASSET_UPDATED',
          details: {
            assetId: asset.id,
            ...(quantityMovement ? { movementId: quantityMovement.id, quantityBefore: asset.quantity, quantityChange: quantityDelta, quantityAfter: requestedQuantity } : {}),
            before: { assetNumber: asset.assetNumber, name: asset.name, category: asset.category, acquisitionCost: asset.acquisitionCost.toString(), currency: asset.currency },
            after: { assetNumber: updated.assetNumber, name: updated.name, category: updated.category, acquisitionCost: acquisitionCost.toString(), currency: dto.currency ?? asset.currency, photoUpdated: Boolean(dto.photoBase64 || dto.removePhoto) },
          },
        },
      });
      if (typeof dto.officeResponsibleName === 'string') {
        if (asset.status === 'DISPOSED') throw new BadRequestException('Choisissez un bien actif pour modifier le responsable du local.');
        await this.writeOfficeResponsible(transaction, companyId, location, dto.officeResponsibleName, usesCtrsAssetCode(company));
      }
      const { photoSize, ...details } = updated;
      return { ...details, hasPhoto: photoSize !== null };
    });
  }

  async getPhoto(id: string, companyId: string) {
    const asset = await this.prisma.fixedAsset.findFirst({ where: { id, companyId }, select: { photoData: true, photoMimeType: true } });
    if (!asset?.photoData || !asset.photoMimeType) throw new NotFoundException('Aucune photo n’est enregistrée pour ce bien.');
    return { data: Buffer.from(asset.photoData), mimeType: asset.photoMimeType };
  }

  async remove(id: string, companyId: string, userId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const asset = await transaction.fixedAsset.findFirst({ where: { id, companyId }, include: { movements: true } });
      if (!asset) throw new NotFoundException('Bien patrimonial introuvable.');
      if (asset.movements.some((movement) => movement.movementType !== 'ACQUISITION')) throw new ConflictException('Ce bien possède des mouvements. Enregistrez plutôt sa sortie du patrimoine afin de conserver son historique.');
      const inventories = await transaction.fixedAssetInventory.findMany({ where: { companyId }, select: { year: true, items: true } });
      const recordedInventory = inventories.find((inventory) => Array.isArray(inventory.items) && inventory.items.some((item) => item && typeof item === 'object' && 'assetId' in item && item.assetId === id));
      if (recordedInventory) throw new ConflictException(`Ce bien apparaît dans la fiche d’inventaire clôturée ${recordedInventory.year}. La suppression est bloquée pour préserver le rapport annuel.`);
      await transaction.fixedAsset.delete({ where: { id: asset.id } });
      await transaction.auditLog.create({ data: {
        companyId, userId, action: 'FIXED_ASSET_DELETED',
        details: {
          assetId: asset.id, assetNumber: asset.assetNumber, name: asset.name, category: asset.category,
          acquisitionCost: asset.acquisitionCost.toString(), currency: asset.currency,
          originalQuantity: asset.originalQuantity, quantity: asset.quantity,
          deletedMovements: asset.movements.map((movement) => ({ movementType: movement.movementType, movementDate: movement.movementDate.toISOString(), description: movement.description })),
        },
      } });
      return { id, deleted: true };
    });
  }

  async addMovement(
    assetId: string,
    dto: CreateFixedAssetMovementDto,
    companyId: string,
    userId: string,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      const asset = await transaction.fixedAsset.findFirst({
        where: { id: assetId, companyId },
      });
      if (!asset) throw new NotFoundException('Bien patrimonial introuvable.');
      if (asset.status === 'DISPOSED') {
        throw new ConflictException(
          'Un bien sorti du patrimoine ne peut plus recevoir de mouvement.',
        );
      }
      if (dto.movementType === 'ASSIGNMENT' && !dto.assignedTo?.trim()) {
        throw new BadRequestException(
          'Indiquez la personne à qui le bien est affecté.',
        );
      }
      if (dto.movementType === 'TRANSFER' && !dto.location?.trim()) {
        throw new BadRequestException(
          'Indiquez le bureau ou le lieu de destination.',
        );
      }
      if (
        ['MAINTENANCE', 'RETURN', 'DISPOSAL', 'QUANTITY_INCREASE', 'QUANTITY_DECREASE'].includes(dto.movementType) &&
        !dto.description?.trim()
      ) {
        throw new BadRequestException(
          'Un commentaire est requis pour cet événement.',
        );
      }
      const quantityMovement = ['QUANTITY_INCREASE', 'QUANTITY_DECREASE'].includes(dto.movementType);
      if (quantityMovement && (!dto.quantity || !dto.description?.trim())) throw new BadRequestException('Indiquez la quantité et le motif de l’ajustement.');
      const quantityDelta = dto.movementType === 'QUANTITY_INCREASE' ? (dto.quantity ?? 0) : dto.movementType === 'QUANTITY_DECREASE' ? -(dto.quantity ?? 0) : 0;
      if (asset.quantity + quantityDelta < 1) throw new BadRequestException('La diminution doit laisser au moins une unité. Utilisez « Sortie du patrimoine » pour retirer le bien entièrement.');
      if (asset.quantity + quantityDelta > 100000) throw new BadRequestException('La quantité totale ne peut pas dépasser 100 000 unités.');

      const nextAssignee =
        dto.movementType === 'ASSIGNMENT'
          ? dto.assignedTo?.trim() || null
          : asset.assignedTo;
      const nextLocation =
        dto.movementType === 'TRANSFER'
          ? dto.location?.trim() || null
          : asset.location;
      const nextStatus =
        dto.movementType === 'DISPOSAL'
          ? 'DISPOSED'
          : dto.movementType === 'MAINTENANCE'
            ? 'MAINTENANCE'
            : dto.movementType === 'RETURN'
              ? 'ACTIVE'
              : asset.status;
      const movementDate = dto.movementDate
        ? new Date(dto.movementDate)
        : new Date();
      if (movementDate < asset.acquiredAt) {
        throw new BadRequestException(
          'La date du mouvement ne peut pas précéder l’acquisition du bien.',
        );
      }
      if (movementDate.getTime() > Date.now()) {
        throw new BadRequestException(
          'La date du mouvement ne peut pas être dans le futur.',
        );
      }
      const lastMovement = await transaction.fixedAssetMovement.findFirst({
        where: { companyId, assetId: asset.id },
        orderBy: [{ movementDate: 'desc' }, { createdAt: 'desc' }],
        select: { movementDate: true },
      });
      if (lastMovement && movementDate < lastMovement.movementDate) {
        throw new BadRequestException(
          'La date doit être égale ou postérieure au dernier mouvement enregistré.',
        );
      }

      const updated = await transaction.fixedAsset.updateMany({
        where: { id: asset.id, companyId, quantity: asset.quantity, status: { not: 'DISPOSED' } },
        data: {
          assignedTo: nextAssignee,
          location: nextLocation,
          ...(nextLocation !== asset.location ? { locationCode: null } : {}),
          status: nextStatus,
          quantity: asset.quantity + quantityDelta,
        },
      });
      if (!updated.count) {
        throw new ConflictException(
          'Le bien a été modifié simultanément. Actualisez la page.',
        );
      }

      const movement = await transaction.fixedAssetMovement.create({
        data: {
          companyId,
          assetId: asset.id,
          movementType: dto.movementType,
          movementDate,
          fromAssignee: asset.assignedTo,
          toAssignee: nextAssignee,
          fromLocation: asset.location,
          toLocation: nextLocation,
          description: dto.description?.trim() || null,
          quantityDelta: quantityDelta || null,
        },
      });
      await transaction.auditLog.create({
        data: {
          companyId,
          userId,
          action: 'FIXED_ASSET_MOVED',
          details: {
            assetId: asset.id,
            assetNumber: asset.assetNumber,
            movementType: dto.movementType,
            movementId: movement.id,
            quantityBefore: asset.quantity,
            quantityChange: quantityDelta,
            quantityAfter: asset.quantity + quantityDelta,
          },
        },
      });
      return movement;
    });
  }
}
