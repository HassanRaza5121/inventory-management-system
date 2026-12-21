import { DueDateInput } from "../deadlines/calendar";
import { randomUUID } from "node:crypto";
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
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { HandoverEvidenceService } from "./handover-evidence.service";
import { maxPdfBytes, PdfUpload } from "../http/pdf-upload";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import { AssetCustodyService } from "./asset-custody.service";
import { AssetReadService } from "./asset-read.service";
import {
  AssetQuery,
  HandoverQuery,
  IssueAsset,
  RecipientQuery,
  RegisterAsset,
  RespondToHandover,
  ReturnAsset,
  RequestAssetReturn,
  TransferAsset,
} from "./dto";
import { handoverPdf } from "./handover-pdf";

@Controller("assets")
@UseGuards(SessionGuard)
export class AssetsController {
  constructor(
    private readonly reader: AssetReadService,
    private readonly custody: AssetCustodyService,
    private readonly evidence: HandoverEvidenceService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: AssetQuery, @Req() request: AuthRequest) {
    return this.reader.list(query, request);
  }

  @Get("mine")
  @Header("Cache-Control", "no-store")
  mine(@Query() query: HandoverQuery, @Req() request: AuthRequest) {
    return this.reader.mine(query, request);
  }

  @Get("recipients")
  @Header("Cache-Control", "no-store")
  recipients(@Query() query: RecipientQuery, @Req() request: AuthRequest) {
    return this.reader.recipients(query, request);
  }

  @Get("location-options")
  @Header("Cache-Control", "no-store")
  locations(@Query() query: RecipientQuery, @Req() request: AuthRequest) {
    return this.reader.locationOptions(query, request);
  }

  @Get("item-options")
  @Header("Cache-Control", "no-store")
  items(@Query() query: RecipientQuery, @Req() request: AuthRequest) {
    return this.reader.itemOptions(query, request);
  }

  @Get("handovers/:id/receipt")
  @Header("Cache-Control", "no-store")
  async receipt(
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    const record = await this.reader.receipt(
      id,
      request,
      request.requestId ?? randomUUID(),
    );
    return new StreamableFile(await handoverPdf(record), {
      type: "application/pdf",
      disposition: `attachment; filename="handover-${record.id}.pdf"`,
    });
  }

  @Post("handovers/:id/evidence")
  @UseGuards(OriginGuard)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { files: 1, fields: 0, fileSize: maxPdfBytes },
    }),
  )
  @Header("Cache-Control", "no-store")
  uploadEvidence(
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file: PdfUpload | undefined,
    @Req() request: AuthRequest,
  ) {
    return this.evidence.upload(id, file, request);
  }

  @Get("handovers/:assignmentId/evidence/:id")
  @Header("Cache-Control", "no-store")
  @Header("Content-Security-Policy", "sandbox; default-src 'none'")
  async downloadEvidence(
    @Param("assignmentId", ParseUUIDPipe) assignmentId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    const content = await this.evidence.download(assignmentId, id, request);
    return new StreamableFile(content, {
      type: "application/pdf",
      disposition: `attachment; filename="signed-handover-${id}.pdf"`,
    });
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(
    @Param("id", ParseUUIDPipe) id: string,
    @Query() query: HandoverQuery,
    @Req() request: AuthRequest,
  ) {
    return this.reader.detail(id, query, request);
  }

  @Post()
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  register(@Body() input: RegisterAsset, @Req() request: AuthRequest) {
    return this.custody.register(input, request);
  }

  @Post(":id/issue")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  issue(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: IssueAsset,
    @Req() request: AuthRequest,
  ) {
    return this.custody.issue(id, input, request);
  }

  @Post(":id/transfer")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  transfer(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: TransferAsset,
    @Req() request: AuthRequest,
  ) {
    return this.custody.transfer(id, input, request);
  }

  @Post("handovers/:id/return-due")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  setReturnDue(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: DueDateInput,
    @Req() request: AuthRequest,
  ) {
    return this.custody.setReturnDue(id, input, request);
  }

  @Post("handovers/:id/response")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  respond(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: RespondToHandover,
    @Req() request: AuthRequest,
  ) {
    return this.custody.respond(id, input, request);
  }

  @Post("handovers/:id/return-request")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  requestReturn(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: RequestAssetReturn,
    @Req() request: AuthRequest,
  ) {
    return this.custody.requestReturn(id, input, request);
  }

  @Post("handovers/:id/return")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  acceptReturn(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: ReturnAsset,
    @Req() request: AuthRequest,
  ) {
    return this.custody.acceptReturn(id, input, request);
  }
}
