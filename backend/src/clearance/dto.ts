import { DueDateInput } from "../deadlines/calendar";
import { IsBoolean, IsIn, IsOptional, IsUUID, Matches } from "class-validator";
import { codePattern, referencePattern } from "../catalog/dto";

export class ClearanceQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @IsIn(["open", "closed", "it-pending"])
  view?: "open" | "closed" | "it-pending";
}

export class StartClearance extends DueDateInput {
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
