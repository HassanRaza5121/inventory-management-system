import {
  IsArray,
  IsIn,
  IsOptional,
  Matches,
  ArrayMaxSize,
  ArrayMinSize,
  MaxLength,
} from "class-validator";

export const labelCode =
  /^(?:[A-Z0-9][A-Z0-9_.-]{0,95}|A:[A-F0-9]{32}|[IL]:[A-Z0-9][A-Z0-9_-]{0,31})$/i;

export class LabelLookup {
  @Matches(labelCode)
  code!: string;
}

export class LabelBatch {
  @IsIn(["a4", "single"])
  layout!: "a4" | "single";

  @IsOptional()
  @IsIn(["code128", "qr"])
  format?: "code128" | "qr";

  @Matches(/^[ -~]*\S[ -~]*$/)
  @MaxLength(70)
  companyName!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(98)
  @Matches(labelCode, { each: true })
  codes!: string[];
}
