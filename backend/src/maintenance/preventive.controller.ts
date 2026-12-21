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
  CompletePlan,
  CompletionQuery,
  CreatePlan,
  PlanQuery,
} from "./preventive.dto";
import { PreventiveService } from "./preventive.service";

@Controller("maintenance/plans")
@UseGuards(SessionGuard)
export class PreventiveController {
  constructor(private readonly service: PreventiveService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: PlanQuery, @Req() request: AuthRequest) {
    return this.service.list(query, request);
  }

  @Get(":id/history")
  @Header("Cache-Control", "no-store")
  history(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: CompletionQuery,
    @Req() request: AuthRequest,
  ) {
    return this.service.history(id, query, request);
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  create(@Body() input: CreatePlan, @Req() request: AuthRequest) {
    return this.service.create(input, request);
  }

  @Post(":id/complete")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  complete(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: CompletePlan,
    @Req() request: AuthRequest,
  ) {
    return this.service.complete(id, input, request);
  }

  @Post(":id/archive")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  archive(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.archive(id, request);
  }
}
