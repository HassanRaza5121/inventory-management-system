import { calendarDay } from "../deadlines/calendar";
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  Max,
} from "class-validator";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";
import { ObservationKind } from "../generated/prisma/client";
import { labelCode } from "../labels/dto";

export class CountQuery {
  @IsOptional()
  @IsUUID()
  after?: string;
}

export class OpenCount {
  @Matches(referencePattern)
  counterRef!: string;

  @Matches(codePattern)
  locationCode!: string;

  @IsOptional()
  @Matches(codePattern)
  categoryCode?: string;

  @IsBoolean()
  spotCheck!: boolean;
}

export class ScheduleCount extends OpenCount {
  @IsUUID("4")
  requestKey!: string;

  @Matches(calendarDay)
  dueOn!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(366)
  intervalDays?: number;
}

export class StartScheduledCount {
  @Matches(calendarDay)
  dueOn!: string;
}

export class RecordObservation {
  @IsEnum(ObservationKind)
  kind!: ObservationKind;

  @Matches(labelCode)
  code!: string;

  @Matches(codePattern)
  locationCode!: string;

  @IsOptional()
  @Matches(/^\d{1,15}(?:\.\d{1,3})?$/)
  quantity?: string;
}

export class CountDecision {
  @IsIn(["approve", "recount", "cancel"])
  action!: "approve" | "recount" | "cancel";

  @Matches(namePattern)
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @Matches(referencePattern)
  counterRef?: string;
}
