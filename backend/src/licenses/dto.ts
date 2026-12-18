import {
  IsEnum,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";
import { LicenseCycle, LicenseKind } from "../generated/prisma/client";

export class LicenseQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class RenewalInput {
  @IsInt()
  @Min(1)
  @Max(100000)
  quantity!: number;

  @IsEnum(LicenseCycle)
  cycle!: LicenseCycle;

  @Matches(/^\d{1,16}(?:\.\d{1,2})?$/)
  cost!: string;

  @Matches(/^[A-Z]{3}$/)
  currency!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  renewsOn!: string;

  @Matches(referencePattern)
  ownerRef!: string;
}

export class CreateLicense extends RenewalInput {
  @Matches(codePattern)
  itemCode!: string;

  @Matches(codePattern)
  vendorCode!: string;

  @Matches(/^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,99}$/)
  reference!: string;

  @IsEnum(LicenseKind)
  kind!: LicenseKind;
}

export class GrantInput {
  @IsOptional()
  @Matches(referencePattern)
  employeeRef?: string;

  @IsOptional()
  @Matches(codePattern)
  teamCode?: string;
}

export class LicenseReason {
  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;
}
