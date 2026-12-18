import { Transform } from "class-transformer";
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { codePattern } from "../catalog/dto";

function uppercase({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

export class OpeningFile {
  @IsString()
  @MaxLength(48 * 1024)
  csv!: string;
}

export class OpeningCommit extends OpeningFile {
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  previewToken!: string;
}

export class PilotQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class ReportQuery {
  @IsOptional()
  @Transform(uppercase)
  @Matches(codePattern)
  locationCode?: string;
}

export class ReconciliationProposal {
  @IsIn(["ASSET_MISSING", "STOCK_COUNT"])
  kind!: "ASSET_MISSING" | "STOCK_COUNT";

  @IsOptional()
  @Matches(/^[A-Z0-9_.-]{1,96}$/)
  @Transform(uppercase)
  tag?: string;

  @IsOptional()
  @Transform(uppercase)
  @Matches(codePattern)
  itemCode?: string;

  @IsOptional()
  @Transform(uppercase)
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @Matches(/^\d{1,15}(?:\.\d{1,3})?$/)
  counted?: string;

  @Matches(/\S/u)
  @MaxLength(300)
  reason!: string;
}

export class ReconciliationDecision {
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";

  @Matches(/\S/u)
  @MaxLength(300)
  reason!: string;
}
