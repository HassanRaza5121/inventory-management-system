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
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import {
  CreateLicense,
  GrantInput,
  LicenseQuery,
  LicenseReason,
  RenewalInput,
} from "./dto";
import { LicenseService } from "./license.service";

@Controller("licenses")
@UseGuards(SessionGuard)
export class LicenseController {
  constructor(private readonly service: LicenseService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: LicenseQuery, @Req() request: AuthRequest) {
    return this.service.list(query.after, request);
  }

  @Get("exit-tasks")
  @Header("Cache-Control", "no-store")
  tasks(@Query() query: LicenseQuery, @Req() request: AuthRequest) {
    return this.service.tasks(query.after, request);
  }

  @Post("exit-tasks/:id/clear")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  clear(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: LicenseReason,
    @Req() request: AuthRequest,
  ) {
    return this.service.clearTask(id, input.reason.trim(), request);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  create(@Body() input: CreateLicense, @Req() request: AuthRequest) {
    return this.service.create(input, request);
  }

  @Post(":id/renew")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  renew(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: RenewalInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.renew(id, input, request);
  }

  @Get(":id/grants")
  @Header("Cache-Control", "no-store")
  grants(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: LicenseQuery,
    @Req() request: AuthRequest,
  ) {
    return this.service.grants(id, query.after, request);
  }

  @Post(":id/grants")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  grant(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: GrantInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.grant(id, input, request);
  }

  @Post(":id/grants/:grantId/revoke")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  revoke(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("grantId", ParseUUIDPipe) grantId: string,
    @Body() input: LicenseReason,
    @Req() request: AuthRequest,
  ) {
    return this.service.revoke(id, grantId, input.reason.trim(), request);
  }
}
