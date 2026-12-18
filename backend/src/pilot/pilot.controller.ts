import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { checkActor } from "../assets/asset-access";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { requireStockReader } from "../stock/stock-access";
import {
  OpeningCommit,
  OpeningFile,
  PilotQuery,
  ReconciliationDecision,
  ReconciliationProposal,
  ReportQuery,
} from "./dto";
import { OpeningImportService } from "./opening-import.service";
import { ReconciliationService } from "./reconciliation.service";

@Controller("pilot")
@UseGuards(SessionGuard)
export class PilotController {
  constructor(
    private readonly opening: OpeningImportService,
    private readonly reconciliation: ReconciliationService,
    private readonly db: DatabaseService,
  ) {}

  @Get("template")
  @Header("Cache-Control", "no-store")
  template(@Req() request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    return new StreamableFile(
      Buffer.from(
        "kind,itemCode,locationCode,legacyIdentifier,serial,condition,employeeRef,quantity\n",
      ),
      {
        type: "text/csv; charset=utf-8",
        disposition: 'attachment; filename="opening-inventory.csv"',
      },
    );
  }

  @Post("opening/preview")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  preview(@Body() input: OpeningFile, @Req() request: AuthRequest) {
    return this.opening.preview(input.csv, request);
  }

  @Post("opening/commit")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  commit(@Body() input: OpeningCommit, @Req() request: AuthRequest) {
    return this.opening.commit(input.csv, input.previewToken, request);
  }

  @Get("reconciliation")
  @Header("Cache-Control", "no-store")
  list(@Query() query: PilotQuery, @Req() request: AuthRequest) {
    return this.reconciliation.list(request, query.after);
  }

  @Post("reconciliation")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  propose(@Body() input: ReconciliationProposal, @Req() request: AuthRequest) {
    return this.reconciliation.propose(input, request);
  }

  @Post("reconciliation/:id/decision")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  decide(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ReconciliationDecision,
    @Req() request: AuthRequest,
  ) {
    return this.reconciliation.decide(id, input, request);
  }

  @Get("reports")
  @Header("Cache-Control", "no-store")
  reports(@Query() query: ReportQuery, @Req() request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        requireStockReader(await checkActor(tx, request));
        const locationCode = query.locationCode ?? null;
        const assets = await tx.asset.groupBy({
          by: ["status"],
          where: { physicalLocationCode: query.locationCode },
          _count: { _all: true },
          orderBy: { status: "asc" },
        });
        const [stock] = await tx.$queryRaw<
          { positions: number; mismatches: number; low: number }[]
        >`
        WITH ledger AS (
          SELECT m.item_code, e.location_code, sum(e.delta) AS total
          FROM stock_entries e JOIN stock_movements m ON m.id = e.movement_id
          WHERE (${locationCode}::varchar IS NULL OR e.location_code = ${locationCode}::varchar)
          GROUP BY m.item_code, e.location_code
        ), positions AS (
          SELECT p.* FROM stock_positions p
          WHERE (${locationCode}::varchar IS NULL OR p.location_code = ${locationCode}::varchar)
        )
        SELECT count(*)::integer AS positions,
          count(*) FILTER (WHERE coalesce(p.on_hand, 0) <> coalesce(l.total, 0))::integer AS mismatches,
          count(*) FILTER (WHERE p.reorder_point IS NOT NULL AND p.on_hand <= p.reorder_point
            AND i.active AND c.active AND g.active AND loc.active)::integer AS low
        FROM positions p FULL JOIN ledger l USING (item_code, location_code)
        LEFT JOIN item_definitions i ON p.item_code = i.code
        LEFT JOIN item_categories c ON i.category_code = c.code
        LEFT JOIN item_groups g ON c.group_code = g.code
        LEFT JOIN locations loc ON p.location_code = loc.code`;
        const repairs = await tx.assetIncident.count({
          where: {
            closedAt: null,
            asset: { physicalLocationCode: query.locationCode },
          },
        });
        return {
          locationCode,
          assets: assets.map((row) => ({
            status: row.status,
            count: row._count._all,
          })),
          stock,
          repairs,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
