import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { compare } from 'bcryptjs';
import { PrismaService } from '../database/prisma.service';
import { LoginDto } from './auth.dto';
import type { AuthenticatedUser } from './authenticated-user';
import { preferCabinetTransparency } from './default-workspace';

export const ACCESS_TOKEN_LIFETIME = '1h';
const ACCESS_SECONDS = 60 * 60;
const MAX_SESSION_SECONDS = 8 * ACCESS_SECONDS;
const nowSeconds = () => Math.floor(Date.now() / 1000);

function startedAt(token: Pick<AuthenticatedUser, 'iat' | 'sessionStartedAt'>) {
  const value = token.sessionStartedAt ?? token.iat;
  if (!value || !Number.isSafeInteger(value) || value > nowSeconds()) {
    throw new UnauthorizedException('Session invalide.');
  }
  return value;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      include: {
        memberships: {
          where: { isActive: true, company: { isActive: true } },
          select: {
            companyId: true,
            role: true,
            company: { select: { legalName: true, tradeName: true, logoUrl: true } },
          },
        },
      },
    });

    if (
      !user ||
      !user.isActive ||
      !(await compare(dto.password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Adresse email ou mot de passe invalide.');
    }

    if (user.platformRole === 'PLATFORM_MANAGING_PARTNER') {
      const companies = await this.prisma.company.findMany({
        where: { isActive: true },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true },
        orderBy: { legalName: 'asc' },
      });
      const company = dto.companyId
        ? companies.find(({ id }) => id === dto.companyId)
        : preferCabinetTransparency(companies, (item) => item)[0];
      if (!company) throw new UnauthorizedException('Aucun espace de travail actif n’est disponible.');
      return this.issueSession(user, {
        companyId: company.id,
        role: 'PLATFORM_MANAGING_PARTNER',
        company,
      });
    }

    const configuredPlatformAdminEmail =
      process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
    if (
      !user.isPlatformAdmin &&
      configuredPlatformAdminEmail &&
      user.email.toLowerCase() === configuredPlatformAdminEmail
    ) {
      await this.prisma.$transaction(async (transaction) => {
        await transaction.user.update({
          where: { id: user.id },
          data: { isPlatformAdmin: true },
        });
        const initialCompanyId = user.memberships[0]?.companyId;
        if (initialCompanyId) {
          await transaction.auditLog.create({
            data: {
              companyId: initialCompanyId,
              userId: user.id,
              action: 'PLATFORM_ADMIN_BOOTSTRAPPED',
              details: { email: user.email },
            },
          });
        }
      });
      user.isPlatformAdmin = true;
    }

    if (!user.memberships.length && !user.isPlatformAdmin) {
      throw new UnauthorizedException('Aucun espace de travail n’est associé à ce compte.');
    }
    if (user.isPlatformAdmin) {
      const companies = await this.prisma.company.findMany({
        where: { isActive: true },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true },
        orderBy: { legalName: 'asc' },
      });
      if (!companies.length) {
        throw new UnauthorizedException('Aucun espace de travail n’est disponible.');
      }
      const company = dto.companyId
        ? companies.find(({ id }) => id === dto.companyId)
        : preferCabinetTransparency(companies, (item) => item)[0];
      if (!company) {
        throw new UnauthorizedException('Cet espace n’est pas autorisé pour ce compte.');
      }
      return this.issueSession(user, {
        companyId: company.id,
        role: 'PLATFORM_SUPER_ADMIN',
        company,
      });
    }
    if (!dto.companyId && user.memberships.length > 1) {
      return {
        requiresCompanySelection: true as const,
        companies: preferCabinetTransparency(user.memberships, (item) => item.company).map(({ companyId, role, company }) => ({
          id: companyId,
          name: company.tradeName || company.legalName,
          logoUrl: company.logoUrl,
          role,
        })),
      };
    }
    const membership = dto.companyId
      ? user.memberships.find(({ companyId }) => companyId === dto.companyId)
      : user.memberships[0];
    if (!membership) {
      throw new UnauthorizedException('Cet espace n’est pas autorisé pour ce compte.');
    }
    return this.issueSession(user, membership);
  }

  async companies(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true, isPlatformAdmin: true, platformRole: true },
    });
    if (!user?.isActive) throw new UnauthorizedException('Session invalide.');
    if (user.isPlatformAdmin) {
      const companies = await this.prisma.company.findMany({
        where: { isActive: true },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true },
        orderBy: { legalName: 'asc' },
      });
      return companies.map((company) => ({
        id: company.id,
        name: company.tradeName || company.legalName,
        role: 'PLATFORM_SUPER_ADMIN' as const,
      }));
    }
    if (user.platformRole === 'PLATFORM_MANAGING_PARTNER') {
      const companies = await this.prisma.company.findMany({
        where: { isActive: true },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true },
        orderBy: { legalName: 'asc' },
      });
      return companies.map((company) => ({
        id: company.id,
        name: company.tradeName || company.legalName,
        logoUrl: company.logoUrl,
        role: 'PLATFORM_MANAGING_PARTNER' as const,
      }));
    }
    const memberships = await this.prisma.companyMembership.findMany({
      where: { userId, isActive: true, user: { isActive: true } },
      select: {
        companyId: true,
        role: true,
        company: { select: { legalName: true, tradeName: true, logoUrl: true } },
      },
      orderBy: { company: { legalName: 'asc' } },
    });
    return memberships.map(({ companyId, role, company }) => ({
      id: companyId,
      name: company.tradeName || company.legalName,
      role,
    }));
  }

  async renew(user: AuthenticatedUser) {
    const now = nowSeconds();
    const start = startedAt(user);
    if (!user.exp || user.exp <= now) throw new UnauthorizedException('Session expirée.');
    const duration = Math.min(ACCESS_SECONDS, start + MAX_SESSION_SECONDS - now);
    if (duration <= 0) throw new UnauthorizedException('Session expirée.');
    // Keep the current token if it already reaches the absolute session limit.
    if (now + duration <= user.exp) return { accessToken: null };
    return {
      accessToken: await this.jwt.signAsync({
        sub: user.sub, email: user.email, name: user.name,
        companyId: user.companyId, role: user.role, sessionStartedAt: start,
      }, { expiresIn: duration }),
    };
  }

  async switchCompany(userId: string, companyId: string, currentSession?: AuthenticatedUser) {
    const start = currentSession ? startedAt(currentSession) : nowSeconds();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, isActive: true, isPlatformAdmin: true, platformRole: true },
    });
    if (!user?.isActive) throw new UnauthorizedException('Session invalide.');
    if (user.isPlatformAdmin) {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true, isActive: true },
      });
      if (!company?.isActive) throw new UnauthorizedException('Entreprise introuvable ou archivée.');
      return this.issueSession(user, {
        companyId: company.id,
        role: 'PLATFORM_SUPER_ADMIN',
        company,
      }, start);
    }
    if (user.platformRole === 'PLATFORM_MANAGING_PARTNER') {
      const company = await this.prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, legalName: true, tradeName: true, logoUrl: true, isActive: true },
      });
      if (!company?.isActive) throw new UnauthorizedException('Entreprise introuvable ou archivée.');
      return this.issueSession(user, {
        companyId: company.id,
        role: 'PLATFORM_MANAGING_PARTNER',
        company,
      }, start);
    }
    const membership = await this.prisma.companyMembership.findFirst({
      where: { userId, companyId, isActive: true, user: { isActive: true }, company: { isActive: true } },
      select: {
        companyId: true,
        role: true,
        company: { select: { legalName: true, tradeName: true, logoUrl: true } },
      },
    });
    if (!membership) {
      throw new UnauthorizedException('Cet espace n’est pas autorisé pour ce compte.');
    }
    return this.issueSession(user, membership, start);
  }

  private async issueSession(
    user: { id: string; email: string; name: string },
    membership: {
      companyId: string;
      role: import('@prisma/client').UserRole;
      company: { legalName: string; tradeName: string | null; logoUrl: string | null };
    },
    start = nowSeconds(),
  ) {
    const duration = Math.min(ACCESS_SECONDS, start + MAX_SESSION_SECONDS - nowSeconds());
    if (duration <= 0) throw new UnauthorizedException('Session expirée.');
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      name: user.name,
      companyId: membership.companyId,
      role: membership.role,
      sessionStartedAt: start,
    }, { expiresIn: duration });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: duration === ACCESS_SECONDS ? ACCESS_TOKEN_LIFETIME : duration,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: membership.role,
        companyId: membership.companyId,
        companyName:
          membership.role === 'PLATFORM_SUPER_ADMIN'
            ? 'Administration globale'
            : membership.company.tradeName || membership.company.legalName,
        companyLogoUrl: membership.company.logoUrl,
      },
    };
  }
}
