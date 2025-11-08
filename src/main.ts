import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // 1) Activer CORS pour Angular en dev
  app.enableCors({
    origin: '*', // ou '*' pour autoriser toutes les origines
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true, // si vous utilisez les cookies / sessions
  });

  // ✅ VALIDATION GLOBALE STRICTE
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      validateCustomDecorators: true,
      // ✅ IMPORTANT: Activer la validation stricte
      stopAtFirstError: false,
      dismissDefaultMessages: false,
    }),
  );

  // Global prefix
  //app.setGlobalPrefix('api');

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
