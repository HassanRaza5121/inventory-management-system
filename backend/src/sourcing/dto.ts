import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { codePattern, namePattern } from "../catalog/dto";

const day = /^\d{4}-\d{2}-\d{2}$/;

export class SourcingPolicyInput {
  @IsInt()
  @Min(1)
  @Max(10)
  minimumQuotes!: number;
}

export class QuoteInput {
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toUpperCase() : value,
  )
  @Matches(codePattern)
  vendorCode!: string;

  @Matches(/^\d{1,8}(?:\.\d{1,2})?$/)
  unitPrice!: string;

  @IsInt()
  @Min(0)
  @Max(365)
  deliveryDays!: number;

  @Matches(namePattern)
  @MaxLength(300)
  terms!: string;

  @Matches(namePattern)
  @MaxLength(100)
  reference!: string;

  @Matches(day)
  validUntil!: string;

  @IsOptional()
  @Matches(day)
  sampleDue?: string;
}

export class SampleInput {
  @IsIn(["reschedule", "receive", "pass", "fail"])
  action!: "reschedule" | "receive" | "pass" | "fail";

  @Matches(namePattern)
  @MaxLength(300)
  notes!: string;

  @IsOptional()
  @Matches(day)
  due?: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(120)
  evidenceRef?: string;
}

export class ExceptionInput {
  @IsUUID()
  quoteId!: string;

  @Matches(namePattern)
  @MaxLength(300)
  rationale!: string;
}

export class ExceptionDecision {
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";

  @Matches(namePattern)
  @MaxLength(300)
  notes!: string;
}
