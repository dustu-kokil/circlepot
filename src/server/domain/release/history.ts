export const observedHour = 60 * 60 * 1_000;
const displayedHours = 24;

export function utcHour(at: Date) {
  return new Date(Math.floor(at.getTime() / observedHour) * observedHour);
}

export function hourlyTimeline(entries: { hour: Date; hadError: boolean }[], now = new Date()) {
  const lastHour = utcHour(now).getTime();
  const byHour = new Map(entries.map(({ hour, hadError }) => [hour.getTime(), hadError]));
  return Array.from({ length: displayedHours }, (_, offset) => {
    const time = lastHour - (displayedHours - 1 - offset) * observedHour;
    const hadError = byHour.get(time);
    const state = hadError === undefined ? "UNOBSERVED" : hadError ? "ERROR" : "OK";
    return { hour: new Date(time).toISOString(), state } as const;
  });
}
