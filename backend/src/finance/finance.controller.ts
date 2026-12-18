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
  ApprovalPolicyInput,
  BudgetInput,
  BudgetQuery,
  SupplierCreditDecision,
  SupplierCreditInput,
} from "./dto";
import { FinanceService } from "./finance.service";

@Controller("purchasing/finance")
@UseGuards(SessionGuard)
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get("budgets")
  @Header("Cache-Control", "no-store")
  budgets(@Query() query: BudgetQuery, @Req() request: AuthRequest) {
    return this.service.budgets(query, request);
  }

  @Post("budgets")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  setBudget(@Body() input: BudgetInput, @Req() request: AuthRequest) {
    return this.service.setBudget(input, request);
  }

  @Post("policy")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  setPolicy(@Body() input: ApprovalPolicyInput, @Req() request: AuthRequest) {
    return this.service.setPolicy(input.secondApprovalFrom, request);
  }

  @Get("orders/:orderId/credits")
  @Header("Cache-Control", "no-store")
  credits(
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Req() request: AuthRequest,
  ) {
    return this.service.credits(orderId, request);
  }

  @Post("orders/:orderId/credits")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  propose(
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Body() input: SupplierCreditInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.proposeCredit(orderId, input, request);
  }

  @Post("orders/:orderId/credits/:id/decision")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  decide(
    @Param("orderId", ParseUUIDPipe) orderId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: SupplierCreditDecision,
    @Req() request: AuthRequest,
  ) {
    return this.service.decideCredit(orderId, id, input, request);
  }
}
