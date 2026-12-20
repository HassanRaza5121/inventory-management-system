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
  CorrectionInput,
  DeliveryInput,
  FulfillmentInput,
  ItemSearch,
  OrderQuery,
  PurchaseDecision,
  PurchaseQuery,
  ReceiptInput,
  RequestInput,
  TermsInput,
} from "./dto";
import { PurchasingService } from "./purchasing.service";

@Controller("purchasing")
@UseGuards(SessionGuard)
export class PurchasingController {
  constructor(private readonly service: PurchasingService) {}

  @Get("request-items")
  @Header("Cache-Control", "no-store")
  itemOptions(@Query() query: ItemSearch) {
    return this.service.itemOptions(query.search);
  }

  @Get("requests")
  @Header("Cache-Control", "no-store")
  requests(@Query() query: PurchaseQuery, @Req() context: AuthRequest) {
    return this.service.requests(query, context);
  }

  @Post("requests")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  create(@Body() input: RequestInput, @Req() context: AuthRequest) {
    return this.service.createRequest(input, context);
  }

  @Get("requests/:id/availability")
  @Header("Cache-Control", "no-store")
  availability(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() context: AuthRequest,
  ) {
    return this.service.availability(id, context);
  }

  @Post("requests/:id/order")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  propose(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: TermsInput,
    @Req() context: AuthRequest,
  ) {
    return this.service.propose(id, input, context);
  }

  @Post("requests/:id/fulfill")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  fulfill(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: FulfillmentInput,
    @Req() context: AuthRequest,
  ) {
    return this.service.fulfill(id, input, context);
  }

  @Get("orders")
  @Header("Cache-Control", "no-store")
  orders(@Query() query: OrderQuery, @Req() context: AuthRequest) {
    return this.service.orders(query, context);
  }

  @Post("orders/:id/transition")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  transition(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: PurchaseDecision,
    @Req() context: AuthRequest,
  ) {
    return this.service.changeOrder(id, input, context);
  }

  @Post("orders/:id/delivery")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  delivery(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: DeliveryInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.updateDelivery(id, input, request);
  }

  @Get("orders/:id/receipts")
  @Header("Cache-Control", "no-store")
  receipts(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: PurchaseQuery,
    @Req() context: AuthRequest,
  ) {
    return this.service.receipts(id, query, context);
  }

  @Post("orders/:id/receipts")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  receive(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ReceiptInput,
    @Req() context: AuthRequest,
  ) {
    return this.service.receive(id, input, context);
  }

  @Post("receipts/:id/correction")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  correct(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: CorrectionInput,
    @Req() context: AuthRequest,
  ) {
    return this.service.correct(id, input, context);
  }
}
