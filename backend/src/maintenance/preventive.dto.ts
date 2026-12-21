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
import { namePattern } from "../catalog/dto";
import { calendarDay } from "../deadlines/calendar";

export class PlanQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @IsIn(["active", "archived", "all"])
  status?: "active" | "archived" | "all";
}

export class CompletionQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class CreatePlan {
  @IsUUID("4")
  requestKey!: string;

  @IsUUID()
  assetId!: string;

  @Matches(namePattern)
  @MaxLength(120)
  task!: string;

  @IsOptional()
  @Matches(namePattern)
  @MaxLength(600)
  instructions?: string;

  @Matches(calendarDay)
  dueOn!: string;

  @IsInt()
  @Min(1)
  @Max(366)
  intervalDays!: number;
}

export class CompletePlan {
  @Matches(calendarDay)
  dueOn!: string;

  @Matches(namePattern)
  @MaxLength(600)
  notes!: string;
}
