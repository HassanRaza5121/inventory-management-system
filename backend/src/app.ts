import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Response } from "express";
import { AuditService } from "./audit/audit.service";
import { API_SETTINGS, ApiSettings } from "./config/environment";
import { DatabaseService } from "./database/database.service";
import { HealthController } from "./health/health.controller";
import { ErrorFilter, RequestWithId } from "./http/error.filter";

@Module({
  controllers: [HealthController],
  providers: [DatabaseService, AuditService],
})
class AppModule {}

export async function createApp(
  settings: ApiSettings,
): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      providers: [{ provide: API_SETTINGS, useValue: settings }],
    },
    { abortOnError: false, logger: ["error", "warn"] },
  );
  app.disable("x-powered-by");
  app.setGlobalPrefix("api");
  app.use((request: RequestWithId, response: Response, next: NextFunction) => {
    request.requestId = randomUUID();
    response.setHeader("X-Request-Id", request.requestId);
    response.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();

  if (settings.docsEnabled) {
    const document = new DocumentBuilder()
      .setTitle("Office Inventory API")
      .setVersion("0.1")
      .build();
    SwaggerModule.setup(
      "docs",
      app,
      () => SwaggerModule.createDocument(app, document),
      { useGlobalPrefix: true },
    );
  }
  return app;
}
