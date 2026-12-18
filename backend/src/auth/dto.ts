import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from "class-validator";
import { AppRole, EmploymentStatus } from "../generated/prisma/client";
import { directoryIdPattern, emergencyLoginPattern } from "./settings";

export class EmergencyLogin {
  @IsString()
  @Matches(emergencyLoginPattern)
  login!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;
}

export class ProvisionAccount {
  @IsString()
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/)
  employeeRef!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  displayName!: string;

  @IsString()
  @Matches(directoryIdPattern)
  objectId!: string;
}

export class UpdateAccess {
  @ValidateIf((dto: UpdateAccess) => dto.enabled !== undefined)
  @IsBoolean()
  enabled?: boolean;

  @ValidateIf((dto: UpdateAccess) => dto.employmentStatus !== undefined)
  @IsEnum(EmploymentStatus)
  employmentStatus?: EmploymentStatus;

  @ValidateIf((dto: UpdateAccess) => dto.roles !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @ArrayMaxSize(8)
  @IsEnum(AppRole, { each: true })
  roles?: AppRole[];
}
