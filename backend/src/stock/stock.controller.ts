import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import {
  ConversionInput,
  LotQuery,
  MovementQuery,
  PositionQuery,
  PostMovement,
  ReorderInput,
  ReverseMovement,
  ScaleInput,
} from "./dto";
import { StockLedgerService } from "./stock-ledger.service";
import { StockReadService } from "./stock-read.service";
import { StockSettingsService } from "./stock-settings.service";

@Controller("stock")
@UseGuards(SessionGuard)
export class StockController {
  constructor(
    private readonly ledger: StockLedgerService,
    private readonly read: StockReadService,
    private readonly settings: StockSettingsService,
  ) {}

  @Get("lots")
  @Header("Cache-Control", "no-store")
  lots(@Query() query: LotQuery, @Req() request: AuthRequest) {
    return this.read.lots(query, request);
  }

  @Get("positions")
  @Header("Cache-Control", "no-store")
  positions(@Query() query: PositionQuery, @Req() request: AuthRequest) {
    return this.read.positions(query, request);
  }

  @Get("positions/:id/reconciliation")
  @Header("Cache-Control", "no-store")
  reconcile(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.read.reconcile(id, request);
  }

  @Get("movements")
  @Header("Cache-Control", "no-store")
  movements(@Query() query: MovementQuery, @Req() request: AuthRequest) {
    return this.read.movements(query, request);
  }

  @Get("movements/:id")
  @Header("Cache-Control", "no-store")
  movement(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.read.movement(id, request);
  }

  @Post("movements")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  post(@Body() input: PostMovement, @Req() request: AuthRequest) {
    return this.ledger.post(input, request);
  }

  @Post("movements/:id/reverse")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  reverse(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ReverseMovement,
    @Req() request: AuthRequest,
  ) {
    return this.ledger.reverse(id, input, request);
  }

  @Get("items/:code")
  @Header("Cache-Control", "no-store")
  itemSettings(@Param("code") code: string, @Req() request: AuthRequest) {
    return this.settings.itemSettings(code, request);
  }

  @Put("items/:code/scale")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  scale(
    @Param("code") code: string,
    @Body() input: ScaleInput,
    @Req() request: AuthRequest,
  ) {
    return this.settings.setScale(code, input, request);
  }

  @Put("items/:code/conversions")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  conversion(
    @Param("code") code: string,
    @Body() input: ConversionInput,
    @Req() request: AuthRequest,
  ) {
    return this.settings.setConversion(code, input, request);
  }

  @Put("items/:code/locations/:locationCode/reorder")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  reorder(
    @Param("code") code: string,
    @Param("locationCode") locationCode: string,
    @Body() input: ReorderInput,
    @Req() request: AuthRequest,
  ) {
    return this.settings.setReorder(code, locationCode, input, request);
  }
}
