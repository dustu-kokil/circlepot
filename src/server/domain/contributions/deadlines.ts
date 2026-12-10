import { Temporal } from "@js-temporal/polyfill";

export function roundDeadlines(openedAt: Date, period: "WEEKLY" | "MONTHLY", timeZone: string, graceDays: number) {
  const opened = Temporal.Instant.fromEpochMilliseconds(openedAt.getTime()).toZonedDateTimeISO(timeZone);
  const due = opened.add(period === "WEEKLY" ? { weeks: 1 } : { months: 1 });
  return { dueAt: new Date(due.epochMilliseconds), graceEndsAt: new Date(due.add({ days: graceDays }).epochMilliseconds) };
}
