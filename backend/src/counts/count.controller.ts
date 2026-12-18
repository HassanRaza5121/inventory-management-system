import {
  Body,
  Controller,
  Delete,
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
import { CountService } from "./count.service";
import { CountDecision, CountQuery, OpenCount, RecordObservation } from "./dto";

@Controller("counts")
@UseGuards(SessionGuard)
export class CountController {
  constructor(private readonly service: CountService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: CountQuery, @Req() request: AuthRequest) {
    return this.service.list(query.after, request);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.detail(id, request);
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  open(@Body() input: OpenCount, @Req() request: AuthRequest) {
    return this.service.open(input, request);
  }

  @Post(":id/observations")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  record(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: RecordObservation,
    @Req() request: AuthRequest,
  ) {
    return this.service.record(id, input, request);
  }

  @Delete(":id/observations/:observationId")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  remove(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("observationId", ParseUUIDPipe) observationId: string,
    @Req() request: AuthRequest,
  ) {
    return this.service.remove(id, observationId, request);
  }

  @Post(":id/submit")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  submit(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.submit(id, request);
  }

  @Post(":id/review")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  review(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: CountDecision,
    @Req() request: AuthRequest,
  ) {
    return this.service.review(id, input, request);
  }
}
