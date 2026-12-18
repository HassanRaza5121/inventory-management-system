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
      const [result] = await this.database.$queryRaw<{ ready: boolean }[]>`
        SELECT bool_and(to_regclass('public.' || name) IS NOT NULL) AS ready
        FROM unnest(ARRAY['audit_events','accounts','app_sessions','oidc_flows',
          'org_units','employees','locations','vendors','item_groups','item_categories',
          'item_definitions','directory_revision','employee_imports','assets','asset_assignments','asset_tag_counters',
          'stock_item_policies','stock_unit_conversions','stock_positions','stock_movements','stock_entries',
          'supply_requests','purchase_orders','purchase_receipts','receipt_corrections','supply_fulfillments']) AS listings(name)
      `;
      if (!result?.ready) throw new ServiceUnavailableException();
    } catch {
      throw new ServiceUnavailableException();
    }
    return { status: "ok" };
  }
}
