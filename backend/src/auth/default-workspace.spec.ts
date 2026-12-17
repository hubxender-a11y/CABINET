import type { JwtService } from '@nestjs/jwt';
import { hash } from 'bcryptjs';
import type { PrismaService } from '../database/prisma.service';
import { AuthService } from './auth.service';

describe('Cabinet Transparency login default', () => {
  const cosea = { id: 'cosea', legalName: 'COSEA', tradeName: null, logoUrl: null };
  const ctrs = { id: 'ctrs', legalName: 'Cabinet Transparency CTRS SARLU', tradeName: 'Cabinet Transparency', logoUrl: null };
  const other = { id: 'other', legalName: 'Autre entreprise', tradeName: null, logoUrl: null };
  const member = (company: typeof cosea | typeof ctrs) => ({ companyId: company.id, role: 'ACCOUNTANT', company });
  const signAsync = jest.fn().mockResolvedValue('signed');
  const findUnique = jest.fn();
  const findMany = jest.fn();
  const db = { user: { findUnique }, company: { findMany } };
  const auth = new AuthService(db as unknown as PrismaService, { signAsync } as unknown as JwtService);
  const login = { email: 'default-workspace@example.test', password: 'test-password' };
  let ordinary: object;
  beforeAll(async () => {
    ordinary = { id: 'user', email: login.email, name: 'Example', passwordHash: await hash(login.password, 4), isActive: true, isPlatformAdmin: false, platformRole: null, memberships: [member(cosea), member(ctrs)] };
  });
  beforeEach(() => { jest.clearAllMocks(); findUnique.mockResolvedValue(ordinary); findMany.mockResolvedValue([cosea, ctrs]); });

  it('preselects the authorized Cabinet in a multi-workspace chooser, keeping COSEA available', async () => {
    const result = await auth.login(login);
    expect(result).toMatchObject({ requiresCompanySelection: true, companies: [{ id: 'ctrs' }, { id: 'cosea' }] });
    expect(signAsync).not.toHaveBeenCalled();
  });
  it('honors an explicit authorized COSEA choice', async () => {
    await auth.login({ ...login, companyId: 'cosea' });
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'cosea' }), expect.anything());
  });
  it('never chooses the Cabinet when it is not an authorized membership', async () => {
    findUnique.mockResolvedValue({ ...ordinary, memberships: [member(cosea)] });
    await auth.login(login);
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'cosea' }), expect.anything());
    await expect(auth.login({ ...login, companyId: 'ctrs' })).rejects.toThrow();
  });
  it.each([{ isPlatformAdmin: true }, { platformRole: 'PLATFORM_MANAGING_PARTNER' }])('prefers the Cabinet for authorized platform workspaces: %j', async role => {
    findUnique.mockResolvedValue({ ...ordinary, ...role });
    await auth.login(login);
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'ctrs' }), expect.anything());
  });
  it('preserves the ordinary order when the Cabinet is unavailable', async () => {
    findUnique.mockResolvedValue({ ...ordinary, isPlatformAdmin: true });
    findMany.mockResolvedValue([other, cosea]);
    await auth.login(login);
    expect(signAsync).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'other' }), expect.anything());
  });
});
