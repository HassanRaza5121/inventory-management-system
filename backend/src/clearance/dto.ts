import { IsBoolean, IsOptional, IsUUID, Matches } from "class-validator";
import { codePattern, referencePattern } from "../catalog/dto";

export class ClearanceQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class StartClearance {
  @Matches(referencePattern)
  employeeRef!: string;

  @IsBoolean()
  accessRequired!: boolean;
}

export class CoverageInput {
  @Matches(referencePattern)
  employeeRef!: string;

  @Matches(codePattern)
  departmentCode!: string;

  @IsBoolean()
  active!: boolean;
}
