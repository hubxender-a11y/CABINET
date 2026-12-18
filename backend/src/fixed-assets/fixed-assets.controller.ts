import {
  Body,
  Controller,
  Get,
  Delete,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/authenticated-user';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import {
  CreateFixedAssetInventoryDto,
  CreateFixedAssetDto,
  CreateFixedAssetMovementDto,
  SendFixedAssetReportDto,
  SetFixedAssetOfficeResponsibleDto,
  UpdateFixedAssetDto,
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

  @Get('office-responsibles')
  officeResponsibles(@Req() request: AuthenticatedRequest) {
    return this.assets.officeResponsibles(request.user!.companyId);
  }

  @Patch('office-responsibles')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER, UserRole.ASSET_MANAGER)
  setOfficeResponsible(@Body() dto: SetFixedAssetOfficeResponsibleDto, @Req() request: AuthenticatedRequest) {
    return this.assets.setOfficeResponsible(request.user!.companyId, dto.office, dto.name);
  }

  @Get('intake-removals/:sourceId')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER)
  intakeRemovals(
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.intakeRemovals(request.user!.companyId, sourceId);
  }

  @Delete('intake-removals/:sourceId/:code')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER)
  removeIntakeRow(
    @Param('sourceId', new ParseUUIDPipe()) sourceId: string,
    @Param('code') code: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.removeIntakeRow(request.user!.companyId, sourceId, code);
  }

  @Get('inventories')
  listInventories(@Req() request: AuthenticatedRequest) {
    return this.assets.listInventories(request.user!.companyId);
  }

  @Get('inventory-archives')
  listInventoryArchives(@Req() request: AuthenticatedRequest) {
    return this.assets.listInventoryArchives(request.user!.companyId);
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
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER, UserRole.ASSET_MANAGER)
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

  @Patch(':id')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER, UserRole.ASSET_MANAGER)
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateFixedAssetDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.update(
      id,
      dto,
      request.user!.companyId,
      request.user!.sub,
    );
  }

  @Delete(':id')
  @Roles(UserRole.COMPANY_ADMIN, UserRole.ACCOUNTANT, UserRole.FINANCE_MANAGER, UserRole.ASSET_MANAGER)
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.remove(id, request.user!.companyId, request.user!.sub);
  }

  @Get(':id/photo')
  async photo(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const image = await this.assets.getPhoto(id, request.user!.companyId);
    response.set({
      'Content-Type': image.mimeType,
      'Content-Length': image.data.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    response.send(image.data);
  }
}
