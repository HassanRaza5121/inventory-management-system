import { Transform } from "class-transformer";
import {
  IsBoolean,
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
import { codePattern, namePattern } from "../catalog/dto";
import { calendarDay } from "../deadlines/calendar";
import { StockMovementKind } from "../generated/prisma/client";

const quantity = /^\d{1,15}(?:\.\d{1,3})?$/;
const unitPattern = /^[a-z0-9][a-z0-9 ._-]{0,23}$/;
const postingKinds = Object.values(StockMovementKind).filter(
  (kind) => kind !== StockMovementKind.REVERSAL,
);

function code({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}
function unit({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toLowerCase() : value;
}

export class PositionQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  itemCode?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @IsIn(["true"])
  low?: "true";

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class MovementQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  itemCode?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @IsEnum(StockMovementKind)
  kind?: StockMovementKind;
}

export class LotQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  itemCode?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @IsIn(["expired", "expiring"])
  expiry?: "expired" | "expiring";
}

export class LotCodeInput {
  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  lotCode?: string;
}

export class LotInput extends LotCodeInput {
  @IsOptional()
  @Matches(calendarDay)
  expiresOn?: string;
}

// Omit absent lot data to preserve replay compatibility for legacy requests.
export function lotFingerprint(input: LotInput) {
  return input.lotCode || input.expiresOn
    ? [input.lotCode ?? null, input.expiresOn ?? null]
    : [];
}

export class PostMovement extends LotInput {
  @IsUUID("4")
  requestKey!: string;

  @IsIn(postingKinds)
  kind!: Exclude<StockMovementKind, "REVERSAL">;

  @Transform(code)
  @Matches(codePattern)
  itemCode!: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  fromCode?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  toCode?: string;

  @Transform(unit)
  @Matches(unitPattern)
  unit!: string;

  @Matches(quantity)
  quantity!: string;

  @Matches(namePattern)
  @MaxLength(100)
  reference!: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsUUID()
  relatedIssueId?: string;
}

export class ReverseMovement {
  @IsUUID("4")
  requestKey!: string;

  @Matches(namePattern)
  @MaxLength(100)
  reference!: string;

  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}

export class ScaleInput {
  @IsInt()
  @Min(0)
  @Max(3)
  scale!: number;
}

export class ConversionInput {
  @Transform(unit)
  @Matches(unitPattern)
  unit!: string;

  @Matches(quantity)
  factor!: string;

  @IsBoolean()
  active!: boolean;
}

export class ReorderInput {
  @Matches(quantity)
  reorderPoint!: string;

  @Matches(quantity)
  target!: string;

  @Matches(quantity)
  inbound!: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(100)
  inboundReference?: string;
}
