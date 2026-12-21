import { LotCodeInput, LotInput } from "../stock/dto";
import { calendarDay } from "../deadlines/calendar";
import { PurchaseState } from "../generated/prisma/client";
import { Transform } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { codePattern, namePattern } from "../catalog/dto";

const quantity = /^\d{1,8}(?:\.\d{1,3})?$/;
function code({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

export class ItemSearch {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class PurchaseQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

const orderViews = [
  ...Object.values(PurchaseState),
  "receiving",
  "overdue",
] as const;

export class OrderQuery extends PurchaseQuery {
  @IsOptional()
  @IsIn(orderViews)
  view?: (typeof orderViews)[number];
}

export class DeliveryInput {
  @IsOptional()
  @Matches(calendarDay)
  promisedOn?: string | null;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(100)
  trackingReference?: string | null;
}

export class RequestInput {
  @IsUUID("4")
  requestKey!: string;

  @Transform(code)
  @Matches(codePattern)
  itemCode!: string;

  @Transform(code)
  @Matches(codePattern)
  locationCode!: string;

  @Matches(quantity)
  quantity!: string;

  @Matches(namePattern)
  @MaxLength(300)
  purpose!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  needBy!: string;
}

export class TermsInput {
  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  vendorCode?: string;

  @IsOptional()
  @Matches(/^\d{1,8}(?:\.\d{1,2})?$/)
  unitPrice?: string;

  @IsOptional()
  @IsUUID()
  quoteId?: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  selectionReason?: string;
}

export class PurchaseDecision {
  @IsIn(["approve", "reject", "issue", "cancel"])
  action!: "approve" | "reject" | "issue" | "cancel";

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  note?: string;
}

export class FulfillmentInput extends LotCodeInput {
  @IsUUID("4")
  requestKey!: string;

  @Matches(quantity)
  quantity!: string;
}

export class ReceiptInput extends LotInput {
  @IsUUID("4")
  requestKey!: string;

  @Matches(quantity)
  accepted!: string;

  @Matches(quantity)
  rejected!: string;

  @Matches(namePattern)
  @MaxLength(100)
  reference!: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @Matches(/^[ -~]*\S[ -~]*$/, { each: true })
  @MaxLength(100, { each: true })
  serials?: string[];
}

export class CorrectionInput {
  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}
