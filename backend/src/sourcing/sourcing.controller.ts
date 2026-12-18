import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import { maxPdfBytes, PdfUpload } from "../http/pdf-upload";
import {
  ExceptionDecision,
  ExceptionInput,
  QuoteInput,
  SampleInput,
  SourcingPolicyInput,
} from "./dto";
import { SourcingService } from "./sourcing.service";

@Controller("purchasing/sourcing")
@UseGuards(SessionGuard)
export class SourcingController {
  constructor(private readonly service: SourcingService) {}

  @Get("policy")
  @Header("Cache-Control", "no-store")
  policy(@Req() request: AuthRequest) {
    return this.service.policy(request);
  }

  @Post("policy")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  setPolicy(@Body() input: SourcingPolicyInput, @Req() request: AuthRequest) {
    return this.service.setPolicy(input.minimumQuotes, request);
  }

  @Get(":requestId")
  @Header("Cache-Control", "no-store")
  comparison(
    @Param("requestId", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.service.comparison(id, request);
  }

  @Post(":requestId/quotes")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  quote(
    @Param("requestId", ParseUUIDPipe) id: string,
    @Body() input: QuoteInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.saveQuote(id, input, request);
  }

  @Post(":requestId/quotes/:id/sample")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  sample(
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: SampleInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.sample(requestId, id, input, request);
  }

  @Post(":requestId/quotes/:id/sample-attachments")
  @UseGuards(OriginGuard)
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { files: 1, fields: 0, fileSize: maxPdfBytes },
    }),
  )
  @Header("Cache-Control", "no-store")
  upload(
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file: PdfUpload | undefined,
    @Req() request: AuthRequest,
  ) {
    return this.service.upload(requestId, id, file, request);
  }

  @Get(":requestId/quotes/:quoteId/sample-attachments/:id")
  @Header("Cache-Control", "no-store")
  @Header("Content-Security-Policy", "sandbox; default-src 'none'")
  async download(
    @Param("requestId", ParseUUIDPipe) requestId: string,
    @Param("quoteId", ParseUUIDPipe) quoteId: string,
    @Param("id", ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    const file = await this.service.download(requestId, quoteId, id, request);
    return new StreamableFile(file, {
      type: "application/pdf",
      disposition: `attachment; filename="supplier-sample-${id}.pdf"`,
    });
  }

  @Post(":requestId/exception")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  proposeException(
    @Param("requestId", ParseUUIDPipe) id: string,
    @Body() input: ExceptionInput,
    @Req() request: AuthRequest,
  ) {
    return this.service.proposeException(id, input, request);
  }

  @Post(":requestId/exception/decision")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  decideException(
    @Param("requestId", ParseUUIDPipe) id: string,
    @Body() input: ExceptionDecision,
    @Req() request: AuthRequest,
  ) {
    return this.service.decideException(id, input, request);
  }
}
