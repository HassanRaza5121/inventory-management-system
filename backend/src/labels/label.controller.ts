import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from "@nestjs/common";
import { AuthRequest, OriginGuard, SessionGuard } from "../auth/access";
import { LabelBatch, LabelLookup } from "./dto";
import { labelsPdf } from "./label-pdf";
import { LabelService } from "./label.service";

@Controller("labels")
@UseGuards(SessionGuard)
export class LabelController {
  constructor(private readonly service: LabelService) {}

  @Get("lookup")
  @Header("Cache-Control", "no-store")
  lookup(@Query() query: LabelLookup, @Req() request: AuthRequest) {
    return this.service.lookup(query.code, request);
  }

  @Post("pdf")
  @UseGuards(OriginGuard)
  @Header("Cache-Control", "no-store")
  async pdf(@Body() input: LabelBatch, @Req() request: AuthRequest) {
    const labels = await this.service.print(input, request);
    return new StreamableFile(
      await labelsPdf(
        labels,
        input.layout,
        input.companyName.trim(),
        input.format,
      ),
      {
        type: "application/pdf",
        disposition: 'attachment; filename="inventory-labels.pdf"',
      },
    );
  }
}
