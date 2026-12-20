import { DueDateInput } from "../deadlines/calendar";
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
import { ClearanceService } from "./clearance.service";
import { ClearanceQuery, CoverageInput, StartClearance } from "./dto";

@Controller("clearance")
@UseGuards(SessionGuard)
export class ClearanceController {
  constructor(private readonly service: ClearanceService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: ClearanceQuery, @Req() request: AuthRequest) {
    return this.service.list(request, query);
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  start(@Body() input: StartClearance, @Req() request: AuthRequest) {
    return this.service.start(input, request);
  }

  @Post("coverage")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  coverage(@Body() input: CoverageInput, @Req() request: AuthRequest) {
    return this.service.setCoverage(input, request);
  }

  @Post(":id/due")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  due(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: DueDateInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.setDue(id, input, request);
  }

  @Post(":id/access")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  access(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.finish(id, "access", request);
  }

  @Post(":id/close")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  close(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.finish(id, "close", request);
  }
}
