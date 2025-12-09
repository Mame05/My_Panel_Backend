// src/tenant/decorators/tenant.decorators.ts
import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

/**
 * Décorateur pour récupérer le tenant courant depuis la requête
 *
 * @example
 * // Récupérer le tenant complet
 * @Get()
 * getConfig(@CurrentTenant() tenant: any) { ... }
 *
 * // Récupérer une propriété spécifique
 * @Get()
 * getTheme(@CurrentTenant('theme') theme: any) { ... }
 */
export const CurrentTenant = createParamDecorator(
  (data: string, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const tenant = request.tenant;

    // Si une propriété spécifique est demandée
    return data ? tenant?.[data] : tenant;
  },
);

/**
 * Décorateur pour récupérer uniquement l'ID du tenant
 *
 * @example
 * @Get()
 * getSurveys(@TenantId() tenantId: number) { ... }
 */
export const TenantId = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    return request.tenantId;
  },
);

/**
 * Décorateur pour spécifier qu'un module est requis
 * Utilisé avec ModuleEnabledGuard
 *
 * @example
 * @Get('surveys')
 * @RequireModule('survey')
 * @UseGuards(ModuleEnabledGuard)
 * getSurveys() { ... }
 */
export const RequireModule = (module: string) =>
  SetMetadata('requiredModule', module);

/**
 * Décorateur pour marquer une route comme accessible sans tenant
 *
 * @example
 * @Get('health')
 * @SkipTenantCheck()
 * healthCheck() { ... }
 */
export const SkipTenantCheck = () => SetMetadata('skipTenantCheck', true);

/**
 * Décorateur pour marquer une route comme réservée au tenant master
 *
 * @example
 * @Post('tenants')
 * @MasterOnly()
 * @UseGuards(MasterOnlyGuard)
 * createTenant() { ... }
 */
export const MasterOnly = () => SetMetadata('masterOnly', true);
