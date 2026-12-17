import type { JwtService } from '@nestjs/jwt';
import type { PrismaService } from '../database/prisma.service';
import type { AuthenticatedUser } from './authenticated-user';
import { AuthService } from './auth.service';
import { isAssetManagerRouteAllowed } from './asset-manager-access';
import { isManagingPartnerRouteAllowed, isGlobalManagingPartnerRouteAllowed } from './managing-partner-access.guard';

describe('bounded active session renewal', () => {
  const now = 1797489600;
  const user: AuthenticatedUser = {
    sub: 'user', email: 'demo@example.test', name: 'Demo', role: 'ASSET_MANAGER',
    companyId: 'company', iat: now - 3500, exp: now + 100,
  };
  const company = { legalName: 'Demo', tradeName: null, logoUrl: null };
  const signAsync = jest.fn().mockResolvedValue('new-token');
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ id: user.sub, email: user.email, name: user.name, isActive: true }) },
    companyMembership: { findFirst: jest.fn().mockResolvedValue({ companyId: 'other', role: user.role, company }) },
  };
  const auth = new AuthService(prisma as unknown as PrismaService, { signAsync } as unknown as JwtService);
  beforeEach(() => { jest.spyOn(Date, 'now').mockReturnValue(now * 1000); signAsync.mockClear(); });
  afterEach(() => jest.restoreAllMocks());

  it('preserves the actor, current company, role and the original session start', async () => {
    await expect(auth.renew(user)).resolves.toEqual({ accessToken: 'new-token' });
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({
      sub: user.sub, companyId: user.companyId, role: user.role, sessionStartedAt: user.iat,
    }), { expiresIn: 3600 });
  });
  it('cannot renew an already expired token', async () => {
    await expect(auth.renew({ ...user, exp: now })).rejects.toThrow();
    expect(signAsync).not.toHaveBeenCalled();
  });
  it('caps renewal at eight hours since login', async () => {
    await auth.renew({ ...user, sessionStartedAt: now - 8 * 3600 + 147 });
    expect(signAsync).toHaveBeenCalledWith(expect.anything(), { expiresIn: 147 });
  });
  it('does not replace a token that already reaches the limit', async () => {
    await expect(auth.renew({ ...user, sessionStartedAt: now - 8 * 3600 + 100 })).resolves.toEqual({ accessToken: null });
    expect(signAsync).not.toHaveBeenCalled();
  });
  it('rejects sessions past the absolute limit', async () => {
    await expect(auth.renew({ ...user, sessionStartedAt: now - 8 * 3600 })).rejects.toThrow();
  });
  it('keeps the limit when switching workspaces', async () => {
    await auth.switchCompany(user.sub, 'other', { ...user, sessionStartedAt: now - 8 * 3600 + 180 });
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'other', sessionStartedAt: now - 8 * 3600 + 180 }), { expiresIn: 180 });
  });
  it('allows renewal without changing the restricted role maps for other routes', () => {
    for (const allowed of [isAssetManagerRouteAllowed, isManagingPartnerRouteAllowed, isGlobalManagingPartnerRouteAllowed]) {
      expect(allowed('AuthController', 'renew')).toBe(true);
      expect(allowed('UsersController', 'create')).toBe(false);
    }
  });
});
