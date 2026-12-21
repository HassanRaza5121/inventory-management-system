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
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import {
  AssignTechnician,
  ChangeIncident,
  IncidentQuery,
  ReportIncident,
  SetWarranty,
  WarrantyQuery,
} from "./dto";
import { MaintenanceService, maxPhotoBytes } from "./maintenance.service";

@Controller("maintenance")
@UseGuards(SessionGuard)
export class MaintenanceController {
  constructor(private readonly service: MaintenanceService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: IncidentQuery, @Req() request: AuthRequest) {
    return this.service.list(query, request);
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  report(@Body() input: ReportIncident, @Req() request: AuthRequest) {
    return this.service.report(input, request);
  }

  @Get("technicians")
  @Header("Cache-Control", "no-store")
  technicians(@Req() request: AuthRequest) {
    return this.service.technicians(request);
  }

  @Post(":id/technician")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  assign(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: AssignTechnician,
    @Req() request: AuthRequest,
  ) {
    return this.service.assign(id, input, request);
  }

  @Get("warranties")
  @Header("Cache-Control", "no-store")
  warranties(@Query() query: WarrantyQuery, @Req() request: AuthRequest) {
    return this.service.warranties(query, request);
  }

  @Post("warranties/:id")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  warranty(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: SetWarranty,
    @Req() request: AuthRequest,
  ) {
    return this.service.setWarranty(id, input, request);
  }

  @Post(":id/action")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  change(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ChangeIncident,
    @Req() request: AuthRequest,
  ) {
    return this.service.change(id, input, request);
  }

  @Get(":id/history")
  @Header("Cache-Control", "no-store")
  history(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.service.history(id, request);
  }

  @Post(":id/photo")
  @UseGuards(OriginGuard)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { files: 1, fields: 0, fileSize: maxPhotoBytes },
    }),
  )
  @Header("Cache-Control", "no-store")
  uploadPhoto(
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile()
    file: { buffer: Buffer; size: number; mimetype: string } | undefined,
    @Req() request: AuthRequest,
  ) {
    return this.service.uploadPhoto(id, file, request);
  }

  @Get(":id/photo")
  @Header("Cache-Control", "no-store")
  @Header("Content-Security-Policy", "sandbox; default-src 'none'")
  async downloadPhoto(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    const photo = await this.service.downloadPhoto(id, request);
    const extension = photo.mime === "image/png" ? "png" : "jpg";
    return new StreamableFile(photo.content, {
      type: photo.mime,
      disposition: `attachment; filename="fault-${id}.${extension}"`,
    });
  }
}
