import { ForbiddenException } from '@nestjs/common';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { JwtAuthGuard } from './jwt-auth.guard';

function tryRoute(controller: string, handler: string, currentRole: UserRole = UserRole.ASSET_MANAGER) {
  const request = { headers: { authorization: 'Bearer local-test-token' } };
  const ctx = {
    getClass: () => ({ name: controller }),
    getHandler: () => ({ name: handler }),
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const reflector = { getAllAndOverride: () => false } as unknown as Reflector;
  const jwt = { verifyAsync: async () => ({
    sub: 'fake-user', companyId: 'fake-company', role: UserRole.ACCOUNTANT, iat: Math.floor(Date.now() / 1000),
  }) } as unknown as JwtService;
  const prisma = {
    user: { findUnique: async () => ({
      isActive: true, isPlatformAdmin: false, passwordChangedAt: new Date(0),
      memberships: [{ role: currentRole }],
    }) },
    company: { findUnique: async () => ({ isActive: true }) },
  } as unknown as PrismaService;
  return new JwtAuthGuard(reflector, jwt, prisma).canActivate(ctx);
}

describe('Rôle Patrimoine seul', () => {
  it.each(['list', 'listInventories', 'report', 'photo', 'create', 'update', 'remove'])(
    'autorise FixedAssetsController.%s', async (handler) => {
      await expect(tryRoute('FixedAssetsController', handler)).resolves.toBe(true);
    },
  );
  it.each([
    ['InvoicesController', 'list'], ['UsersController', 'list'],
    ['CompanyController', 'update'], ['ArchivesController', 'list'],
    ['DashboardController', 'get'], ['FixedAssetsController', 'closeInventory'],
    ['FixedAssetsController', 'sendReport'], ['FixedAssetsController', 'addMovement'],
    ['FixedAssetsController', 'newUnreviewedAction'],
  ])('bloque %s.%s même si le jeton porte un ancien rôle', async (controller, handler) => {
    await expect(tryRoute(controller, handler)).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('ne modifie pas les accès d’un comptable', async () => {
    await expect(tryRoute('InvoicesController', 'list', UserRole.ACCOUNTANT)).resolves.toBe(true);
  });
});
