import { IsBoolean } from "class-validator";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { codePattern, namePattern } from "../catalog/dto";

const money = /^\d{1,16}(?:\.\d{1,2})?$/;

function code({ value }: { value: unknown }) {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

export class BudgetQuery {
  @IsOptional()
  @Matches(/^20\d\d$|^2100$/)
  year?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  departmentCode?: string;

  @IsOptional()
  @Transform(code)
  @Matches(codePattern)
  after?: string;
}

export class BudgetInput {
  @Transform(code)
  @Matches(codePattern)
  departmentCode!: string;

  @IsInt()
  @Min(2000)
  @Max(2100)
  year!: number;

  @Matches(money)
  allocation!: string;
}

export class ApprovalPolicyInput {
  @Matches(money)
  secondApprovalFrom!: string;

  @IsOptional()
  @IsBoolean()
  financeSignoffRequired?: boolean;
}

export class SupplierCreditInput {
  @Matches(namePattern)
  @MaxLength(100)
  reference!: string;

  @Matches(money)
  amount!: string;

  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}

export class SupplierCreditDecision {
  @IsIn(["approve", "reject"])
  decision!: "approve" | "reject";

  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}
