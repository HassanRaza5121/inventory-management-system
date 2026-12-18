import { randomUUID } from "node:crypto";
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  AccountAdminGuard,
  AuthRequest,
  OriginGuard,
  SessionGuard,
} from "./access";
import { AccountService } from "./account.service";
import { ProvisionAccount, UpdateAccess } from "./dto";

@Controller("admin/accounts")
@UseGuards(SessionGuard, AccountAdminGuard)
export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query("after", new ParseUUIDPipe({ optional: true })) after?: string) {
    return this.accounts.list(after);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  provision(@Body() input: ProvisionAccount, @Req() request: AuthRequest) {
    return this.accounts.create(
      input,
      request.sessionHash,
      request.requestId ?? randomUUID(),
    );
  }

  @Patch(":id")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  changeAccess(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: UpdateAccess,
    @Req() request: AuthRequest,
  ) {
    return this.accounts.update(
      id,
      input,
      request.sessionHash,
      request.requestId ?? randomUUID(),
    );
  }
}
