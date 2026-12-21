import {
  Controller,
  Get,
  Header,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, SessionGuard } from "../auth/access";
import { ExportReport, ReadReport } from "./dto";
import { ReportService } from "./report.service";

@Controller("reports")
@UseGuards(SessionGuard)
export class ReportController {
  constructor(private readonly service: ReportService) {}

  @Get("dashboard")
  @Header("Cache-Control", "no-store")
  dashboard(@Req() request: AuthRequest) {
    return this.service.dashboard(request);
  }

  @Get("workspace")
  @Header("Cache-Control", "no-store")
  workspace(@Req() request: AuthRequest) {
    return this.service.workspace(request);
  }

  @Get()
  @Header("Cache-Control", "no-store")
  entries(@Query() query: ReadReport, @Req() request: AuthRequest) {
    return this.service.read(query, request);
  }

  @Get("export")
  @Header("Cache-Control", "no-store")
  async export(@Query() query: ExportReport, @Req() request: AuthRequest) {
    const data = await this.service.export(query, request);
    return new StreamableFile(data, {
      disposition: `attachment; filename="${query.kind}.${query.format}"`,
      type:
        query.format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
}
