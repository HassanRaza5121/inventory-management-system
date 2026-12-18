import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
} from "@nestjs/swagger";
import { DatabaseService } from "../database/database.service";

@ApiTags("Health")
@Controller("health")
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get("live")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({ description: "The API process is running." })
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  @Header("Cache-Control", "no-store")
  @ApiOkResponse({
    description: "The database and initial schema are accessible.",
  })
  @ApiServiceUnavailableResponse({
    description: "A required dependency is unavailable.",
  })
  async ready() {
    try {
      await this.database
        .$queryRaw`SELECT 1 FROM "public"."audit_events", "public"."accounts", "public"."app_sessions", "public"."oidc_flows" LIMIT 0`;
    } catch {
      throw new ServiceUnavailableException();
    }
    return { status: "ok" };
  }
}
