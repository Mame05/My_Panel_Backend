import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // ✅ VALIDATION GLOBALE STRICTE
  app.useGlobalPipes(new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validateCustomDecorators: true,
    // ✅ IMPORTANT: Activer la validation stricte
    stopAtFirstError: false,
    dismissDefaultMessages: false
  }));

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
