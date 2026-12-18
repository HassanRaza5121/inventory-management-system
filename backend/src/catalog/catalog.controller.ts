import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseEnumPipe,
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
} from "../auth/access";
import { CatalogResource } from "./catalog-access";
import { CatalogService } from "./catalog.service";
import { CatalogCreate, CatalogQuery, CatalogUpdate } from "./dto";

@Controller("catalog")
@UseGuards(SessionGuard)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get(":resource")
  @Header("Cache-Control", "no-store")
  list(
    @Param("resource", new ParseEnumPipe(CatalogResource))
    resource: CatalogResource,
    @Query() query: CatalogQuery,
    @Req() request: AuthRequest,
  ) {
    return this.catalog.list(resource, query, request);
  }

  @Post(":resource")
  @Header("Cache-Control", "no-store")
  @UseGuards(AccountAdminGuard, OriginGuard)
  create(
    @Param("resource", new ParseEnumPipe(CatalogResource))
    resource: CatalogResource,
    @Body() input: CatalogCreate,
    @Req() request: AuthRequest,
  ) {
    return this.catalog.create(resource, input, request);
  }

  @Patch(":resource/:code")
  @Header("Cache-Control", "no-store")
  @UseGuards(AccountAdminGuard, OriginGuard)
  update(
    @Param("resource", new ParseEnumPipe(CatalogResource))
    resource: CatalogResource,
    @Param("code") code: string,
    @Body() input: CatalogUpdate,
    @Req() request: AuthRequest,
  ) {
    return this.catalog.update(resource, code, input, request);
  }
}
