/** Optional AUTO START / AUTO FINISH, as the ride forms hold it (server: sql/065). */
export interface Automation {
  autoStart: boolean;
  /** Length of the ride in minutes, or null. Exclusive with `autoFinishAt`. */
  autoFinishAfterMin: number | null;
  /** ISO instant, or null. */
  autoFinishAt: string | null;
}

export const NO_AUTOMATION: Automation = {
  autoStart: false,
  autoFinishAfterMin: null,
  autoFinishAt: null,
};

/** Only what was switched on, for a create request: a ride without automation sends nothing. */
export function automationForCreate(a: Automation): Partial<Automation> {
  return {
    ...(a.autoStart ? { autoStart: true } : {}),
    ...(a.autoFinishAfterMin ? { autoFinishAfterMin: a.autoFinishAfterMin } : {}),
    ...(a.autoFinishAt ? { autoFinishAt: a.autoFinishAt } : {}),
  };
}

const clock = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const duration = (min: number) =>
  min % 60 === 0 ? `${min / 60} h` : `${Math.floor(min / 60)} h ${min % 60} min`;

/** The organizer's one-line summary; empty when both options are off. */
export function automationSummary(a: Partial<Automation>, startsAt: string | null): string[] {
  const out: string[] = [];
  if (a.autoStart && startsAt) out.push(`AUTO START ${clock.format(new Date(startsAt))}`);
  if (a.autoFinishAt) out.push(`AUTO FINISH ${clock.format(new Date(a.autoFinishAt))}`);
  else if (a.autoFinishAfterMin)
    out.push(`AUTO FINISH ${duration(a.autoFinishAfterMin)} after the start`);
  return out;
}
