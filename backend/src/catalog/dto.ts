import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from "class-validator";
import {
  ItemKind,
  LocationKind,
  OrgUnitKind,
} from "../generated/prisma/client";

export const codePattern = /^[A-Z0-9][A-Z0-9_-]{0,31}$/;
export const referencePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
export const namePattern = /^[^\p{Cc}]*\S[^\p{Cc}]*$/u;
const units = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,23}$/;
const kinds = [
  ...Object.values(OrgUnitKind),
  ...Object.values(LocationKind),
  ...Object.values(ItemKind),
];

function normalizeCode({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim().toUpperCase() : value;
}

export class CatalogQuery {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  after?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  search?: string;

  @IsOptional()
  @IsIn(["active", "archived", "all"])
  activity?: "active" | "archived" | "all";
}

export class CatalogCreate {
  @Transform(normalizeCode)
  @Matches(codePattern)
  code!: string;

  @Matches(namePattern)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsIn(kinds)
  kind?: OrgUnitKind | LocationKind | ItemKind;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(codePattern)
  parentCode?: string;

  @IsOptional()
  @Matches(units)
  baseUnit?: string;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;
}

export class CatalogUpdate {
  @ValidateIf((dto: CatalogUpdate) => dto.name !== undefined)
  @Matches(namePattern)
  @MaxLength(120)
  name?: string;

  @ValidateIf((dto: CatalogUpdate) => dto.active !== undefined)
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string | null;
}

export class EmployeeInput {
  @Matches(referencePattern)
  employeeRef!: string;

  @Matches(namePattern)
  @MaxLength(120)
  displayName!: string;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(codePattern)
  orgUnitCode?: string | null;

  @IsOptional()
  @Matches(referencePattern)
  managerRef?: string | null;
}

export class EmployeeUpdate {
  @ValidateIf((dto: EmployeeUpdate) => dto.displayName !== undefined)
  @Matches(namePattern)
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @Transform(normalizeCode)
  @Matches(codePattern)
  orgUnitCode?: string | null;

  @IsOptional()
  @Matches(referencePattern)
  managerRef?: string | null;

  @ValidateIf((dto: EmployeeUpdate) => dto.active !== undefined)
  @IsBoolean()
  active?: boolean;
}

export class ImportFile {
  @IsString()
  @MaxLength(56_000)
  csv!: string;
}

export class ImportCommit extends ImportFile {
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  previewToken!: string;
}
