import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CreateFixedAssetInventoryDto,
  CreateFixedAssetDto,
  CreateFixedAssetMovementDto,
  SendFixedAssetReportDto,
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

  async closeInventory(
    dto: CreateFixedAssetInventoryDto,
    companyId: string,
    userId: string,
    userName: string,
  ) {
    const inventoryDate = new Date(`${dto.inventoryDate.slice(0, 10)}T00:00:00.000Z`);
    if (
      Number.isNaN(inventoryDate.getTime()) ||
      inventoryDate.getUTCFullYear() !== dto.year
    ) {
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

    const assets = await this.prisma.fixedAsset.findMany({
      where: { companyId, acquiredAt: { lte: endOfInventoryDate } },
      orderBy: [{ location: 'asc' }, { category: 'asc' }, { name: 'asc' }],
    });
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
        acquiredAt: asset.acquiredAt.toISOString(),
        acquisitionYear: asset.acquiredAt.getUTCFullYear(),
        condition: item.condition,
        conditionLabel: conditionLabels[item.condition],
        value: new Prisma.Decimal(asset.acquisitionCost).toString(),
        currency: asset.currency,
        assignedTo: asset.assignedTo,
        location: item.location?.trim() || asset.location || 'Local à préciser',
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

    const rows = assets.map((asset) => {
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
        inServiceAt: asset.inServiceAt,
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
        .filter((movement) => movement.movementDate >= start && movement.movementDate <= end)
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

  async list(companyId: string) {
    const assets = await this.prisma.fixedAsset.findMany({
      where: { companyId },
      include: {
        movements: {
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
      return {
        ...asset,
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
    const acquiredAt = new Date(dto.acquiredAt);
    const inServiceAt = new Date(dto.inServiceAt);
    if (!dto.assetNumber.trim() || !dto.name.trim() || !dto.category.trim()) {
      throw new BadRequestException(
        'Le numéro, la désignation et la catégorie du bien sont requis.',
      );
    }
    if (!acquisitionCost.gt(0)) {
      throw new BadRequestException(
        'Le coût d’acquisition doit être supérieur à zéro.',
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

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const asset = await transaction.fixedAsset.create({
          data: {
            companyId,
            assetNumber: dto.assetNumber.trim(),
            name: dto.name.trim(),
            category: dto.category.trim(),
            serialNumber: dto.serialNumber?.trim() || null,
            acquiredAt,
            inServiceAt,
            acquisitionCost,
            residualValue,
            usefulLifeMonths: dto.usefulLifeMonths,
            currency: dto.currency,
            assignedTo: dto.assignedTo?.trim() || null,
            location: dto.location?.trim() || null,
            notes: dto.notes?.trim() || null,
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
              acquisitionCost: acquisitionCost.toString(),
              currency: asset.currency,
            },
          },
        });
        return asset;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ce numéro d’inventaire est déjà attribué à un bien du cabinet.',
        );
      }
      throw error;
    }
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
        ['MAINTENANCE', 'RETURN', 'DISPOSAL'].includes(dto.movementType) &&
        !dto.description?.trim()
      ) {
        throw new BadRequestException(
          'Un commentaire est requis pour cet événement.',
        );
      }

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
        where: { id: asset.id, companyId, status: { not: 'DISPOSED' } },
        data: {
          assignedTo: nextAssignee,
          location: nextLocation,
          status: nextStatus,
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
          },
        },
      });
      return movement;
    });
  }
}
