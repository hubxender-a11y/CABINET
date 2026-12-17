import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

const moneyAmount = /^\d{1,16}(?:\.\d{1,2})?$/;
const registerPhysicalConditions = ['VERY_GOOD', 'GOOD', 'POOR'] as const;

const assetCurrencies = ['CDF', 'USD'] as const;
const movementTypes = [
  'ASSIGNMENT',
  'TRANSFER',
  'MAINTENANCE',
  'RETURN',
  'DISPOSAL',
  'QUANTITY_INCREASE',
  'QUANTITY_DECREASE',
] as const;

export class SetFixedAssetOfficeResponsibleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  office: string;

  @IsString()
  @MaxLength(160)
  name: string;
}

export class CreateFixedAssetDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  assetNumber?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  category: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsDateString()
  acquiredAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(9999)
  acquisitionYear?: number;

  @IsDateString()
  inServiceAt: string;

  @IsString()
  @Matches(moneyAmount)
  acquisitionCost: string;

  @IsString()
  @Matches(moneyAmount)
  residualValue: string;

  @IsInt()
  @Min(12)
  @Max(600)
  usefulLifeMonths: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity?: number;

  @IsIn(assetCurrencies)
  currency: (typeof assetCurrencies)[number];

  @IsOptional()
  @IsString()
  @MaxLength(160)
  assignedTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  officeResponsibleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  locationCode?: string;

  @IsOptional()
  @IsIn(registerPhysicalConditions)
  physicalCondition?: (typeof registerPhysicalConditions)[number];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsIn(['image/jpeg', 'image/png'])
  photoMimeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_800_000)
  photoBase64?: string;
}

export class UpdateFixedAssetDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  expectedQuantity?: number;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  assetNumber?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  serialNumber?: string | null;

  @IsOptional()
  @IsDateString()
  acquiredAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(9999)
  acquisitionYear?: number;

  @IsOptional()
  @IsDateString()
  inServiceAt?: string;

  @IsOptional()
  @IsString()
  @Matches(moneyAmount)
  acquisitionCost?: string;

  @IsOptional()
  @IsString()
  @Matches(moneyAmount)
  residualValue?: string;

  @IsOptional()
  @IsInt()
  @Min(12)
  @Max(600)
  usefulLifeMonths?: number;

  @IsOptional()
  @IsIn(assetCurrencies)
  currency?: (typeof assetCurrencies)[number];

  @IsOptional()
  @IsString()
  @MaxLength(160)
  assignedTo?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  officeResponsibleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  locationCode?: string | null;

  @IsOptional()
  @IsIn(registerPhysicalConditions)
  physicalCondition?: (typeof registerPhysicalConditions)[number] | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsIn(['image/jpeg', 'image/png'])
  photoMimeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2_800_000)
  photoBase64?: string;

  @IsOptional()
  @IsIn([true, false])
  removePhoto?: boolean;
}

export class CreateFixedAssetMovementDto {
  @IsIn(movementTypes)
  movementType: (typeof movementTypes)[number];

  @IsOptional()
  @IsDateString()
  movementDate?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity?: number;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  assignedTo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class SendFixedAssetReportDto {
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period: string;

  @IsString()
  @MaxLength(1000)
  note: string;
}

const physicalConditions = ['TB', 'B', 'MR', 'MD'] as const;

export class FixedAssetInventoryItemDto {
  @IsUUID()
  assetId: string;

  @IsInt()
  @Min(1)
  @Max(9999)
  quantity: number;

  @IsIn(physicalConditions)
  condition: (typeof physicalConditions)[number];

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observation?: string;
}

export class CreateFixedAssetInventoryDto {
  @IsInt()
  @Min(2000)
  @Max(2100)
  year: number;

  @IsDateString()
  inventoryDate: string;

  @IsString()
  @MinLength(2)
  @MaxLength(180)
  site: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FixedAssetInventoryItemDto)
  items: FixedAssetInventoryItemDto[];
}
