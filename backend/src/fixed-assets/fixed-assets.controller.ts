import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/authenticated-user';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  CreateFixedAssetInventoryDto,
  CreateFixedAssetDto,
  CreateFixedAssetMovementDto,
  SendFixedAssetReportDto,
} from './fixed-assets.dto';
import { FixedAssetsService } from './fixed-assets.service';

@ApiTags('fixed-assets')
@ApiBearerAuth()
@Controller('fixed-assets')
@UseGuards(RolesGuard)
export class FixedAssetsController {
  constructor(private readonly assets: FixedAssetsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.assets.list(request.user!.companyId);
  }

  @Get('inventories')
  listInventories(@Req() request: AuthenticatedRequest) {
    return this.assets.listInventories(request.user!.companyId);
  }

  @Post('inventories')
  @Roles(
    UserRole.COMPANY_ADMIN,
    UserRole.ACCOUNTANT,
    UserRole.FINANCE_MANAGER,
    UserRole.MANAGING_PARTNER,
    UserRole.PLATFORM_MANAGING_PARTNER,
    UserRole.PLATFORM_SUPER_ADMIN,
  )
  closeInventory(
    @Body() dto: CreateFixedAssetInventoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.closeInventory(
      dto,
      request.user!.companyId,
      request.user!.sub,
      request.user!.name,
    );
  }

  @Get('report')
  report(
    @Query('period') period: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.periodReport(period, request.user!.companyId);
  }

  @Post('report/send')
  @Roles(
    UserRole.COMPANY_ADMIN,
    UserRole.FINANCE_MANAGER,
    UserRole.ACCOUNTANT,
    UserRole.CASHIER,
  )
  sendReport(
    @Body() dto: SendFixedAssetReportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.sendPeriodReport(
      dto,
      request.user!.companyId,
      request.user!.sub,
      request.user!.name,
    );
  }

  @Post()
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER)
  create(
    @Body() dto: CreateFixedAssetDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.create(dto, request.user!.companyId, request.user!.sub);
  }

  @Post(':id/movements')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER)
  addMovement(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CreateFixedAssetMovementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.addMovement(
      id,
      dto,
      request.user!.companyId,
      request.user!.sub,
    );
  }
}
