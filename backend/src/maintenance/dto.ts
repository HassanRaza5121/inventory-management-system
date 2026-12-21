import { calendarDay } from "../deadlines/calendar";
import { Transform } from "class-transformer";
import {
  IsEnum,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from "class-validator";
import { codePattern, namePattern } from "../catalog/dto";
import {
  AssetCondition,
  AssetDisposition,
  IncidentState,
} from "../generated/prisma/client";

const reportKinds = ["FAULT", "MISSING"] as const;
const actions = [
  "inspect",
  "repair",
  "repaired",
  "unrepairable",
  "missing",
  "recover",
  "release",
  "propose",
  "approve",
  "reject",
] as const;
const notePattern = /\S/u;

export class IncidentQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @IsEnum(IncidentState)
  state?: IncidentState;
}

export class ReportIncident {
  @IsUUID()
  assetId!: string;

  @IsIn(reportKinds)
  kind!: (typeof reportKinds)[number];

  @Matches(notePattern)
  @MaxLength(600)
  description!: string;
}

export class ChangeIncident {
  @IsIn(actions)
  action!: (typeof actions)[number];

  @Matches(notePattern)
  @MaxLength(600)
  notes!: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @Matches(codePattern)
  vendorCode?: string;

  @IsOptional()
  @Matches(/^\d{1,13}(?:\.\d{1,2})?$/)
  repairCost?: string;

  @IsOptional()
  @IsEnum(AssetCondition)
  condition?: AssetCondition;

  @IsOptional()
  @IsIn(["holder", "stores"])
  destination?: "holder" | "stores";

  @IsOptional()
  @IsEnum(AssetDisposition)
  disposition?: AssetDisposition;

  @IsOptional()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,119}$/)
  evidenceRef?: string;
}

export class AssignTechnician {
  @ValidateIf((_dto, value) => value !== null)
  @IsUUID()
  accountId!: string | null;
}

export class WarrantyQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class SetWarranty {
  @ValidateIf((_dto, value) => value !== null)
  @Matches(calendarDay)
  expiresOn!: string | null;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(120)
  provider?: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(120)
  reference?: string;
}
