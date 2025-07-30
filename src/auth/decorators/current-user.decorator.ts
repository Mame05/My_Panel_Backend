// ===== 7. src/auth/decorators/current-user.decorator.ts =====
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user;

    // ✅ NORMALISATION: Assurer que userId est toujours disponible
    if (user && !user.userId) {
      user.userId = user.sub || user.id;
    }

    return user;
  },
);
