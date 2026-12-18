import { Inject, Injectable, OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { API_SETTINGS, ApiSettings } from "../config/environment";
import { PrismaClient } from "../generated/prisma/client";

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(API_SETTINGS) settings: ApiSettings) {
    super({
      adapter: new PrismaPg({
        connectionString: settings.databaseUrl,
        connectionTimeoutMillis: 2_000,
        statement_timeout: 2_000,
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
