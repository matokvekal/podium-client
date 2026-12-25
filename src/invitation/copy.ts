/**
 * The suggested subtitle and invitation text. Deterministic: the same ride + seed always yields
 * the same words, so "write another" (seed + 1) is a real, repeatable action and a saved seed
 * reproduces the text on any device. No network, no model call.
 *
 * It states ONLY what the ride says about itself — type, time of day, place, distance, climb —
 * and never describes scenery, pace, difficulty or services nobody told it about. The title is
 * not generated: it is always the organizer's own ride name (resolve.ts).
 */

import { IL_REGIONS } from "../lib/regions";
import type { InvitationFacts, InvitationLocale } from "./types";
import { DESCRIPTION_MAX, SUBTITLE_MAX } from "./types";

export interface GeneratedText {
  subtitle: string;
  description: string;
}

type Slot = "morning" | "midday" | "evening";

function slotOf(startsAt: string | null): Slot | null {
  if (!startsAt) return null;
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return null;
  const h = d.getHours();
  return h < 11 ? "morning" : h < 16 ? "midday" : "evening";
}

const SLOT: Record<InvitationLocale, Record<Slot, string>> = {
  en: { morning: "Morning", midday: "Midday", evening: "Evening" },
  he: { morning: "בוקר", midday: "צהריים", evening: "ערב" },
};

const KIND: Record<InvitationLocale, Record<string, string>> = {
  en: {
    road: "road ride",
    mtb: "mountain bike ride",
    gravel: "gravel ride",
    running: "run",
    hiking: "hike",
    "": "ride",
  },
  he: {
    road: "רכיבת כביש",
    mtb: "רכיבת שטח",
    gravel: "רכיבת גראבל",
    running: "ריצה",
    hiking: "טיול רגלי",
    "": "רכיבה",
  },
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function numbers(l: InvitationLocale, f: InvitationFacts): string | null {
  const km = f.distanceKm != null && f.distanceKm > 0 ? Math.round(f.distanceKm) : null;
  const up = f.elevationGain != null && f.elevationGain > 0 ? Math.round(f.elevationGain) : null;
  const climb = up?.toLocaleString("en-US");
  if (l === "he") {
    if (km && up) return `${km} ק״מ ו-${climb} מטר טיפוס`;
    return km ? `${km} ק״מ` : up ? `${climb} מטר טיפוס` : null;
  }
  if (km && up) return `${km} kilometers and ${climb} meters of climbing`;
  return km ? `${km} kilometers` : up ? `${climb} meters of climbing` : null;
}

export function generateText(
  facts: InvitationFacts,
  locale: InvitationLocale,
  seed = 0,
): GeneratedText {
  const he = locale === "he";
  const slot = slotOf(facts.startsAt);
  const kind = KIND[locale][facts.activityType ?? ""] ?? (KIND[locale][""] as string);
  const timed = slot ? (he ? `${kind} ${SLOT.he[slot]}` : `${SLOT.en[slot]} ${kind}`) : kind;
  const region = facts.region ? IL_REGIONS.find((x) => x.key === facts.region) : null;
  const place = region ? (he ? region.he : region.en) : facts.location?.trim() || null;
  const inPlace = place ? (he ? ` · ${place}` : region ? ` in ${place}` : ` from ${place}`) : "";

  const subtitles = [
    `${capital(timed)}${inPlace}`,
    he ? `הצטרפו ל${timed}` : `Join the ${timed.toLowerCase()}`,
    `${capital(kind)}${inPlace}`,
    he ? `${capital(timed)} · מוזמנים` : `You are invited: ${timed.toLowerCase()}`,
  ];
  const n = numbers(locale, facts);
  const descriptions = n
    ? he
      ? [`${n}. מוזמנים להצטרף.`, `בואו לרכוב איתנו: ${n}.`, `${n}. שמרו מקום דרך הקישור.`]
      : [`${n}. Come and join us.`, `Ride with us: ${n}.`, `${n}. Save your spot with the link.`]
    : he
      ? ["מוזמנים להצטרף.", "בואו לרכוב איתנו.", "שמרו מקום דרך הקישור."]
      : ["Come and join us.", "Ride with us.", "Save your spot with the link."];

  return {
    subtitle: clip(subtitles[seed % subtitles.length] as string, SUBTITLE_MAX),
    description: clip(descriptions[seed % descriptions.length] as string, DESCRIPTION_MAX),
  };
}
