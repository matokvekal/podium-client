/**
 * "The track starts here — is that where you meet?" The GPX start and the meeting point are two
 * different things: this only suggests, and fills the meeting place when the organizer says yes.
 */

import { useEffect, useState } from "react";
import { reverseGeocode, startMapUrl } from "../lib/reverse-geocode";

const COPY = {
  en: {
    starts: "The track starts near",
    unnamed: "the point shown on the map",
    map: "Show on map",
    use: "Yes, meet there",
    used: "Meeting point confirmed.",
    other: "Meet somewhere else? Type it in the meeting place field.",
  },
  he: {
    starts: "המסלול מתחיל ליד",
    unnamed: "הנקודה המסומנת במפה",
    map: "הצגה במפה",
    use: "כן, נפגשים שם",
    used: "נקודת המפגש אושרה.",
    other: "נפגשים במקום אחר? כתבו אותו בשדה נקודת המפגש.",
  },
} as const;

export function MeetingPointSuggestion({
  point,
  value,
  onUse,
  locale = "en",
}: {
  /** The track's first point, [lat, lng]. */
  point: readonly [number, number];
  /** What the meeting place field holds now. */
  value: string;
  onUse: (place: string) => void;
  locale?: "en" | "he";
}) {
  const [name, setName] = useState<string | null>(null);
  const [lat, lon] = point;
  const c = COPY[locale];

  useEffect(() => {
    const abort = new AbortController();
    setName(null);
    void reverseGeocode(lat, lon, locale, abort.signal).then((found) => {
      if (!abort.signal.aborted) setName(found);
    });
    return () => abort.abort();
  }, [lat, lon, locale]);

  const confirmed = name != null && value.trim() === name;
  return (
    <div className="stack" data-testid="meeting-suggestion" style={{ gap: 4, fontSize: "var(--text-sm, 0.875rem)" }}>
      <p style={{ margin: 0 }}>
        {c.starts} <bdi>{name ?? c.unnamed}</bdi>
      </p>
      <p style={{ margin: 0, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <a href={startMapUrl(lat, lon)} target="_blank" rel="noreferrer">
          {c.map}
        </a>
        {name && !confirmed && (
          <button type="button" className="button button--quiet" onClick={() => onUse(name)}>
            {c.use}
          </button>
        )}
      </p>
      <p className="muted" style={{ margin: 0 }} role="status">
        {confirmed ? c.used : c.other}
      </p>
    </div>
  );
}
