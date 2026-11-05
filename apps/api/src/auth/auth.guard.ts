import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../database/prisma.service';
import { Role, UserWithProfile } from '../models';
import { JwtPayload } from './auth.service';

const ROLES_KEY = 'roles';

/** Restrict a route to certain roles, e.g. @Roles('admin'). Use together with AuthGuard. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Inject the logged-in user into a controller method: @CurrentUser() user: UserWithProfile */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UserWithProfile => ctx.switchToHttp().getRequest().user,
);

/** Requires a valid "Authorization: Bearer <token>" header. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private prisma: PrismaService, private reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException('Please log in');

    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('Session expired, please log in again');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { lawyerProfile: true },
    });
    if (!user || user.status !== 'active') {
      throw new UnauthorizedException('Account not found or not active');
    }
    req.user = user;

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission to do this');
    }
    return true;
  }
}
