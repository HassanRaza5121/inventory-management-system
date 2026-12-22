import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Module, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NextFunction, Response } from "express";
import { AccountAdminGuard, OriginGuard, SessionGuard } from "./auth/access";
import { AccountController } from "./auth/account.controller";
import { AccountService } from "./auth/account.service";
import { AuthController } from "./auth/auth.controller";
import { DemoAccess } from "./auth/demo-access";
import {
  EntraIdentityProvider,
  IDENTITY_PROVIDER,
  IdentityProvider,
} from "./auth/oidc";
import { SessionService } from "./auth/session.service";
import { AssetsController } from "./assets/assets.controller";
import { AssetReadService } from "./assets/asset-read.service";
import { HandoverEvidenceService } from "./assets/handover-evidence.service";
import { AssetCustodyService } from "./assets/asset-custody.service";
import { ClearanceController } from "./clearance/clearance.controller";
import { ClearanceService } from "./clearance/clearance.service";
import { AuditReviewController } from "./audit/review.controller";
import { AuditService } from "./audit/audit.service";
import { CatalogController } from "./catalog/catalog.controller";
import { CatalogService } from "./catalog/catalog.service";
import { EmployeeController } from "./catalog/employee.controller";
import { EmployeeService } from "./catalog/employee.service";
import { EmployeeImportService } from "./catalog/employee-import.service";
import { API_SETTINGS, ApiSettings } from "./config/environment";
import { DatabaseService } from "./database/database.service";
import { MaintenanceController } from "./maintenance/maintenance.controller";
import { PreventiveController } from "./maintenance/preventive.controller";
import { PreventiveService } from "./maintenance/preventive.service";
import { MaintenanceService } from "./maintenance/maintenance.service";
import { PilotController } from "./pilot/pilot.controller";
import { OpeningImportService } from "./pilot/opening-import.service";
import { ReconciliationService } from "./pilot/reconciliation.service";
import { SourcingController } from "./sourcing/sourcing.controller";
import { SourcingService } from "./sourcing/sourcing.service";
import { FinanceController } from "./finance/finance.controller";
import { FinanceService } from "./finance/finance.service";
import { LicenseController } from "./licenses/license.controller";
import { LicenseService } from "./licenses/license.service";
import { LabelController } from "./labels/label.controller";
import { LabelService } from "./labels/label.service";
import { RemindersController } from "./deadlines/reminders.controller";
import { CountController } from "./counts/count.controller";
import { CountService } from "./counts/count.service";
import { ReportController } from "./reports/report.controller";
import { ReportService } from "./reports/report.service";
import { HealthController } from "./health/health.controller";
import { StockController } from "./stock/stock.controller";
import { StockReceiptImportService } from "./stock/stock-receipt-import.service";
import { StockLedgerService } from "./stock/stock-ledger.service";
import { StockReadService } from "./stock/stock-read.service";
import { StockSettingsService } from "./stock/stock-settings.service";
import { EquipmentRequestService } from "./purchasing/equipment-request.service";
import { PurchasingController } from "./purchasing/purchasing.controller";
import { PurchasingService } from "./purchasing/purchasing.service";
import { ErrorFilter, RequestWithId } from "./http/error.filter";

@Module({
  controllers: [
    HealthController,
    AuthController,
    AccountController,
    CatalogController,
    EmployeeController,
    AssetsController,
    StockController,
    PurchasingController,
    ClearanceController,
    MaintenanceController,
    PreventiveController,
    PilotController,
    SourcingController,
    FinanceController,
    LicenseController,
    LabelController,
    CountController,
    RemindersController,
    ReportController,
    AuditReviewController,
  ],
  providers: [
    DatabaseService,
    AuditService,
    SessionService,
    AccountService,
    CatalogService,
    EmployeeService,
    EmployeeImportService,
    AssetReadService,
    AssetCustodyService,
    HandoverEvidenceService,
    StockLedgerService,
    StockReceiptImportService,
    StockReadService,
    StockSettingsService,
    PurchasingService,
    EquipmentRequestService,
    ClearanceService,
    MaintenanceService,
    PreventiveService,
    OpeningImportService,
    ReconciliationService,
    SourcingService,
    FinanceService,
    LicenseService,
    LabelService,
    CountService,
    ReportService,
    SessionGuard,
    AccountAdminGuard,
    OriginGuard,
  ],
})
class AppModule {}

export async function createApp(
  settings: ApiSettings,
  providerOverride?: IdentityProvider,
  demoAccess?: DemoAccess,
): Promise<NestExpressApplication> {
  if (demoAccess) {
    const database = new URL(settings.databaseUrl);
    if (
      settings.host !== "127.0.0.1" ||
      database.hostname !== "127.0.0.1" ||
      database.pathname !== "/inventory_preview" ||
      database.search ||
      database.hash ||
      settings.auth.entra ||
      settings.auth.emergencyEnabled ||
      providerOverride
    ) {
      throw new Error(
        "Demo access requires the isolated loopback preview database",
      );
    }
  }
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      providers: [
        { provide: API_SETTINGS, useValue: settings },
        { provide: "DEMO_ACCESS", useValue: demoAccess ?? null },
        {
          provide: IDENTITY_PROVIDER,
          useValue:
            providerOverride ??
            (settings.auth.entra
              ? new EntraIdentityProvider(settings.auth.entra)
              : null),
        },
      ],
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
  app.useBodyParser("json", { limit: "128kb" });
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
