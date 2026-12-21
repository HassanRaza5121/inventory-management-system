import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from "class-validator";
import { codePattern, referencePattern } from "../catalog/dto";

export const reportKinds = [
  "spending",
  "holdings",
  "shortages",
  "repairs",
  "licenses",
  "stock",
  "consumption",
  "returns",
  "warranties",
] as const;
export type ReportKind = (typeof reportKinds)[number];

export class ReportFilters {
  @IsOptional()
  @Matches(/^20\d\d-(0[1-9]|1[0-2])$/)
  month?: string;

  @IsOptional()
  @Matches(codePattern)
  departmentCode?: string;

  @IsOptional()
  @Matches(codePattern)
  locationCode?: string;

  @IsOptional()
  @Matches(codePattern)
  categoryCode?: string;

  @IsOptional()
  @Matches(referencePattern)
  employeeRef?: string;
}

export class ReadReport extends ReportFilters {
  @IsIn(reportKinds)
  kind!: ReportKind;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  page?: number;
}

export class ExportReport extends ReportFilters {
  @IsIn(reportKinds)
  kind!: ReportKind;

  @IsIn(["csv", "xlsx"])
  format!: "csv" | "xlsx";
}
