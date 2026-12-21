import { DueDateInput } from "../deadlines/calendar";
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";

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

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(500)
  returnInstructions?: string;
}

export class CoverageInput {
  @Matches(referencePattern)
  employeeRef!: string;

  @Matches(codePattern)
  departmentCode!: string;

  @IsBoolean()
  active!: boolean;
}
