import { BadRequestException } from "@nestjs/common";
import { IsOptional, Matches } from "class-validator";

export const calendarDay = /^20\d{2}-\d{2}-\d{2}$/;

export function dateOnly(value: string): Date {
  if (!calendarDay.test(value)) throw new BadRequestException();
  const date = new Date(value + "T00:00:00.000Z");
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new BadRequestException();
  return date;
}

export function officeToday(at = new Date()): Date {
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  return new Date(day + "T00:00:00.000Z");
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function daysUntil(dueOn: Date, today: Date): number {
  return (dueOn.getTime() - today.getTime()) / 86_400_000;
}

export class DueDateInput {
  @IsOptional()
  @Matches(calendarDay)
  dueOn?: string | null;
}
