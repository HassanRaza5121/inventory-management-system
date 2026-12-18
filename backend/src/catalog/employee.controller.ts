import {
  Body,
  Controller,
  Get,
  Header,
  Param,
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
import {
  CatalogQuery,
  EmployeeInput,
  EmployeeUpdate,
  ImportCommit,
  ImportFile,
} from "./dto";
import { EmployeeImportService } from "./employee-import.service";
import { EmployeeService } from "./employee.service";

@Controller("directory/employees")
@UseGuards(SessionGuard, AccountAdminGuard)
export class EmployeeController {
  constructor(
    private readonly employees: EmployeeService,
    private readonly importer: EmployeeImportService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: CatalogQuery) {
    return this.employees.list(query);
  }

  @Post()
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  create(@Body() input: EmployeeInput, @Req() request: AuthRequest) {
    return this.employees.create(input, request);
  }

  @Patch(":employeeRef")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  update(
    @Param("employeeRef") employeeRef: string,
    @Body() input: EmployeeUpdate,
    @Req() request: AuthRequest,
  ) {
    return this.employees.update(employeeRef, input, request);
  }

  @Post("import/preview")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  preview(@Body() input: ImportFile, @Req() request: AuthRequest) {
    return this.importer.preview(input.csv, request);
  }

  @Post("import/commit")
  @Header("Cache-Control", "no-store")
  @UseGuards(OriginGuard)
  commit(@Body() input: ImportCommit, @Req() request: AuthRequest) {
    return this.importer.commit(input.csv, input.previewToken, request);
  }
}
