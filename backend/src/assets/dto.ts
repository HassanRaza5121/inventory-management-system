import { calendarDay } from "../deadlines/calendar";
import { Transform } from "class-transformer";
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";
import {
  AssetCondition,
  AssetReturnAccessories,
  AssetStatus,
  HandoverResponse,
} from "../generated/prisma/client";

function normalizeCode({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

export class AssetQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Z0-9_.-]{1,96}$/)
  after?: string;

  @IsOptional()
  @IsEnum(AssetStatus)
  status?: AssetStatus;

  @IsOptional()
  @IsIn(["requested"])
  returns?: "requested";
}

export class HandoverQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class RecipientQuery {
  @IsOptional()
  @Matches(referencePattern)
  after?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class RegisterAsset {
  @IsUUID("4")
  requestKey!: string;

  @Transform(normalizeCode)
  @Matches(codePattern)
  itemCode!: string;

  @Transform(normalizeCode)
  @Matches(codePattern)
  locationCode!: string;

  @IsOptional()
  @Matches(/^[ -~]*\S[ -~]*$/)
  @MaxLength(100)
  serial?: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(100)
  legacyIdentifier?: string;

  @IsEnum(AssetCondition)
  condition!: AssetCondition;
}

export class IssueAsset {
  @IsOptional()
  @Matches(calendarDay)
  returnDueOn?: string;

  @Matches(referencePattern)
  employeeRef!: string;

  @Transform(normalizeCode)
  @Matches(codePattern)
  locationCode!: string;

  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedVersion!: number;
}

export class RespondToHandover {
  @IsEnum(HandoverResponse)
  response!: HandoverResponse;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(500)
  reason?: string;
}

export class RequestAssetReturn {
  @Matches(namePattern)
  @MaxLength(300)
  note!: string;
}

export class ReturnAsset {
  @IsOptional()
  @Matches(/^[A-Z0-9_.-]{1,96}$/)
  verifiedTag?: string;

  @IsOptional()
  @Matches(/^[ -~]*\S[ -~]*$/)
  @MaxLength(100)
  verifiedSerial?: string;

  @IsOptional()
  @IsEnum(AssetReturnAccessories)
  accessories?: AssetReturnAccessories;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  accessoriesNote?: string;

  @Transform(normalizeCode)
  @Matches(codePattern)
  locationCode!: string;

  @IsEnum(AssetCondition)
  condition!: AssetCondition;
}

export class TransferAsset {
  @IsUUID()
  assignmentId!: string;

  @IsInt()
  @Min(0)
  @Max(2147483646)
  expectedVersion!: number;

  @IsOptional()
  @Matches(referencePattern)
  employeeRef?: string;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(codePattern)
  departmentCode?: string;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(codePattern)
  custodyLocationCode?: string;

  @IsOptional()
  @Matches(referencePattern)
  delegateRef?: string;

  @Transform(normalizeCode)
  @Matches(codePattern)
  locationCode!: string;

  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}
