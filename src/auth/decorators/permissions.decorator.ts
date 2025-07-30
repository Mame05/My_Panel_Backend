// ===== src/auth/decorators/permissions.decorator.ts =====
import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

export interface RequiredPermission {
  resource: string;
  actions: string[];
}

export const RequirePermissions = (resource: string, actions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, { resource, actions });
