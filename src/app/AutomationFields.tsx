/** The two independent AUTO options of a ride. Both off unless the organizer ticks them. */

import type { Automation } from "../lib/automation";

const COPY = {
  en: {
    title: "Automatic start and finish (optional)",
    start: "Auto start at the departure time",
    finish: "Auto finish",
    after: "After",
    at: "At a set time",
    hours: "hours",
    note: "Only the ride's status changes, even with your phone off. No rider is marked as riding or finished. You can always start or finish by hand.",
  },
  he: {
    title: "התחלה וסיום אוטומטיים (לא חובה)",
    start: "התחלה אוטומטית בשעת היציאה",
    finish: "סיום אוטומטי",
    after: "אחרי",
    at: "בשעה קבועה",
    hours: "שעות",
    note: "רק סטטוס הרכיבה משתנה, גם כשהטלפון כבוי. אף רוכב לא מסומן כרוכב או כמסיים. תמיד אפשר להתחיל ולסיים ידנית.",
  },
} as const;

const HOURS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 24];

/** ISO instant <-> the datetime-local value, in the device's own time zone. */
function toLocal(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function AutomationFields({
  value,
  onChange,
  startsAt,
  locale = "en",
}: {
  value: Automation;
  onChange: (next: Automation) => void;
  /** The departure as the form holds it (local or ISO); used to prefill a set finish time. */
  startsAt: string;
  locale?: "en" | "he";
}) {
  const c = COPY[locale];
  const byTime = value.autoFinishAt != null;
  const finishing = byTime || value.autoFinishAfterMin != null;
  const set = (patch: Partial<Automation>) => onChange({ ...value, ...patch });
  const inHours = (h: number) => {
    const from = startsAt ? new Date(startsAt).getTime() : Date.now();
    return new Date(from + h * 3_600_000).toISOString();
  };

  return (
    <fieldset className="stack" style={{ border: "none", padding: 0, gap: 8, fontSize: "var(--text-sm, 0.875rem)" }}>
      <legend>{c.title}</legend>
      <label className="row" style={{ gap: 8 }}>
        <input
          type="checkbox"
          checked={value.autoStart}
          onChange={(e) => set({ autoStart: e.target.checked })}
        />
        {c.start}
      </label>
      <label className="row" style={{ gap: 8 }}>
        <input
          type="checkbox"
          checked={finishing}
          onChange={(e) =>
            set({ autoFinishAfterMin: e.target.checked ? 240 : null, autoFinishAt: null })
          }
        />
        {c.finish}
      </label>
      {finishing && (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <select
            aria-label={c.finish}
            value={byTime ? "at" : "after"}
            onChange={(e) =>
              set(
                e.target.value === "at"
                  ? { autoFinishAt: inHours(4), autoFinishAfterMin: null }
                  : { autoFinishAt: null, autoFinishAfterMin: 240 },
              )
            }
          >
            <option value="after">{c.after}</option>
            <option value="at">{c.at}</option>
          </select>
          {byTime ? (
            <input
              type="datetime-local"
              aria-label={c.at}
              value={toLocal(value.autoFinishAt as string)}
              onChange={(e) =>
                e.target.value && set({ autoFinishAt: new Date(e.target.value).toISOString() })
              }
            />
          ) : (
            <select
              aria-label={c.after}
              value={value.autoFinishAfterMin ?? 240}
              onChange={(e) => set({ autoFinishAfterMin: Number(e.target.value) })}
            >
              {[...new Set([...HOURS.map((h) => h * 60), value.autoFinishAfterMin ?? 240])]
                .sort((a, b) => a - b)
                .map((min) => (
                  <option key={min} value={min}>
                    {Math.round((min / 60) * 100) / 100} {c.hours}
                  </option>
                ))}
            </select>
          )}
        </div>
      )}
      <p className="muted" style={{ margin: 0 }}>
        {c.note}
      </p>
    </fieldset>
  );
}
