/**
 * Marketing text for the invitation. Deterministic: the same ride + seed always yields the same
 * words, so "generate another" (seed + 1) is a real, repeatable action and a saved seed
 * reproduces the text on any device. No network, no model call.
 *
 * Numbers are only quoted when the ride has them — a sentence never says "0 km".
 */

import { IL_REGIONS } from "../lib/regions";
import type { InvitationFacts, InvitationLocale } from "./types";
import { DESCRIPTION_MAX, HEADLINE_MAX } from "./types";

export interface GeneratedText {
  headline: string;
  description: string;
}

type Slot = "morning" | "midday" | "evening";

function slotOf(startsAt: string | null): Slot {
  if (!startsAt) return "morning";
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return "morning";
  const h = d.getHours();
  return h < 11 ? "morning" : h < 16 ? "midday" : "evening";
}

const HEADLINES: Record<InvitationLocale, Record<Slot, string[]>> = {
  en: {
    morning: [
      "Roll out with us at sunrise",
      "A morning made for riding",
      "Early start, long views",
      "Join the morning ride",
    ],
    midday: [
      "The best ride of the week",
      "Come ride with us",
      "Good company, great road",
      "A ride worth clearing the day for",
    ],
    evening: [
      "Ride into the golden hour",
      "An evening on two wheels",
      "Chase the sunset with us",
      "End the day on the bike",
    ],
  },
  he: {
    morning: [
      "יוצאים עם הזריחה",
      "בוקר שנועד לרכיבה",
      "התחלה מוקדמת, נופים רחוקים",
      "מצטרפים לרכיבת הבוקר",
    ],
    midday: [
      "הרכיבה הכי טובה בשבוע",
      "בואו לרכוב איתנו",
      "חברה טובה, דרך מעולה",
      "רכיבה ששווה לפנות בשבילה את היום",
    ],
    evening: [
      "רוכבים אל שעת הזהב",
      "ערב על שני גלגלים",
      "רודפים אחרי השקיעה",
      "סוגרים את היום על האופניים",
    ],
  },
};

function distanceBit(l: InvitationLocale, f: InvitationFacts): string | null {
  const km = f.distanceKm != null && f.distanceKm > 0 ? Math.round(f.distanceKm) : null;
  const up = f.elevationGain != null && f.elevationGain > 0 ? Math.round(f.elevationGain) : null;
  if (km && up)
    return l === "he" ? `${km} ק״מ ו-${up} מטר טיפוס` : `${km} km with ${up} m of climbing`;
  if (km) return l === "he" ? `${km} ק״מ` : `${km} km`;
  if (up) return l === "he" ? `${up} מטר טיפוס` : `${up} m of climbing`;
  return null;
}

function placeBit(l: InvitationLocale, f: InvitationFacts): string | null {
  const r = f.region ? IL_REGIONS.find((x) => x.key === f.region) : null;
  if (r) return l === "he" ? r.he : r.en;
  return f.location?.trim() || null;
}

const OPENERS: Record<InvitationLocale, string[]> = {
  en: [
    "Two wheels, good people and an open road.",
    "No one gets left behind — just good riding.",
    "Clip in, relax and enjoy the ride.",
    "A friendly pace and a view worth stopping for.",
  ],
  he: [
    "שני גלגלים, אנשים טובים ודרך פתוחה.",
    "אף אחד לא נשאר מאחור — רק רכיבה טובה.",
    "נועלים, נרגעים ונהנים מהדרך.",
    "קצב נעים ונוף ששווה לעצור בשבילו.",
  ],
};

const CLOSERS: Record<InvitationLocale, string[]> = {
  en: [
    "Bring water and a smile.",
    "Tap the link to join.",
    "Save your spot — see you there.",
    "Come as you are.",
  ],
  he: ["תביאו מים וחיוך.", "לחצו על הקישור כדי להצטרף.", "שמרו מקום — נתראה שם.", "בואו כמו שאתם."],
};

function pick<T>(list: readonly T[], seed: number, salt: number): T {
  return list[(seed * 7 + salt) % list.length] as T;
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

export function generateText(
  facts: InvitationFacts,
  locale: InvitationLocale,
  seed = 0,
): GeneratedText {
  const slot = slotOf(facts.startsAt);
  const headline = pick(HEADLINES[locale][slot], seed, 0);
  const dist = distanceBit(locale, facts);
  const place = placeBit(locale, facts);

  const middle = [
    dist && place
      ? locale === "he"
        ? `${dist} ב${place}.`
        : `${dist} in ${place}.`
      : dist
        ? `${dist}.`
        : place
          ? locale === "he"
            ? `מתחילים ב${place}.`
            : `Starting in ${place}.`
          : null,
  ].filter(Boolean) as string[];

  const description = [
    pick(OPENERS[locale], seed, 1),
    ...middle,
    pick(CLOSERS[locale], seed, 2),
  ].join(" ");
  return {
    headline: clip(headline, HEADLINE_MAX),
    description: clip(description, DESCRIPTION_MAX),
  };
}
