import { LotCodeInput, LotInput } from "../stock/dto";
import { calendarDay } from "../deadlines/calendar";
import { PurchaseState } from "../generated/prisma/client";
import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsDefined,
  ValidateNested,
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";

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

export class SupplyRequestQuery extends PurchaseQuery {
  @IsOptional()
  @IsUUID()
  equipmentRequestId?: string;
}

const orderViews = [
  ...Object.values(PurchaseState),
  "receiving",
  "overdue",
  "finance",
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

class RequestDetails {
  @IsUUID("4")
  requestKey!: string;

  @Transform(code)
  @Matches(codePattern)
  locationCode!: string;

  @Matches(namePattern)
  @MaxLength(300)
  purpose!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  needBy!: string;
}

export class RequestLineInput {
  @Transform(code)
  @Matches(codePattern)
  itemCode!: string;

  @Matches(quantity)
  quantity!: string;
}

export class RequestInput extends RequestDetails {
  @Transform(code)
  @Matches(codePattern)
  itemCode!: string;

  @Matches(quantity)
  quantity!: string;
}

export class OnboardingInput extends RequestDetails {
  @Matches(referencePattern)
  employeeRef!: string;

  @IsDefined()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => RequestLineInput)
  lines!: RequestLineInput[];
}

export class EquipmentRequestQuery extends PurchaseQuery {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "REJECTED", "CANCELLED"])
  decision?: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
}

export class EquipmentDecisionInput {
  @IsIn(["approve", "reject", "cancel"])
  action!: "approve" | "reject" | "cancel";

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(300)
  note?: string;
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
  @IsIn([
    "approve",
    "reject",
    "issue",
    "cancel",
    "finance-approve",
    "finance-reject",
  ])
  action!:
    | "approve"
    | "reject"
    | "issue"
    | "cancel"
    | "finance-approve"
    | "finance-reject";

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
