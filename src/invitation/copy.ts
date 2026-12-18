/**
 * Marketing text for the invitation. Deterministic: the same ride + seed always yields the same
 * words, so "generate another" (seed + 1) is a real, repeatable action and a saved seed
 * reproduces the text on any device. No network, no model call.
 *
 * Numbers are only quoted when the ride has them — a sentence never says "0 km".
 */

import { IL_REGIONS } from "../lib/regions";
import type { InvitationFacts, InvitationLocale, TemplateId } from "./types";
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

/**
 * The automatic wording (seed 0) follows the approved Stitch invitations: "THE <REGION>
 * EXPERIENCE" over "<n> kilometers of breathtaking <region> scenery and <m> meters of climbing
 * towards unforgettable views." Numbers appear only when the ride has them.
 */
/** Names as the approved designs write them ("The Jerusalem Hills Experience"). */
const PLACE_EN: Record<string, string> = {
  jerusalem: "Jerusalem Hills",
  carmel: "Mount Carmel",
  gilboa_valleys: "Gilboa",
};

function stitchText(
  facts: InvitationFacts,
  l: InvitationLocale,
  template: TemplateId,
): GeneratedText {
  const km = facts.distanceKm != null && facts.distanceKm > 0 ? Math.round(facts.distanceKm) : null;
  const up =
    facts.elevationGain != null && facts.elevationGain > 0 ? Math.round(facts.elevationGain) : null;
  const region = facts.region ? IL_REGIONS.find((x) => x.key === facts.region) : null;
  const place = region ? (l === "he" ? region.he : (PLACE_EN[region.key] ?? region.en)) : null;
  const he = l === "he";
  const headline = place
    ? he
      ? `חוויית ${place}`
      : `The ${place} Experience`
    : facts.name.trim() || (he ? "רכיבה משותפת" : "The Ride Experience");
  let description: string;
  const fmt = (n: number) => n.toLocaleString("en-US");
  // Each approved template carries its own story line when the ride has both numbers.
  if (km && up && template !== "italian_escape") {
    const u = fmt(up);
    if (he)
      description =
        template === "golden_morning"
          ? `בוקר בלתי נשכח על הכביש — ${km} ק״מ של טיפוסי הרים מתפתלים, ${u} מטר של אופק זהוב וחברה מעולה.`
          : template === "grand_invitation"
            ? `${km} ק״מ בין רכסים שטופי שמש, כרמים ודרכי הרים פתוחות — ${u} מטר טיפוס אל זיכרונות יוצאי דופן.`
            : `דרכים יפות. חברה מעולה. זיכרונות יוצאי דופן — ${km} ק״מ ו-${u} מטר של טיפוסי הרים שטופי שמש.`;
    else
      description =
        template === "golden_morning"
          ? `An unforgettable morning on the road — ${km} kilometers of winding mountain climbs, ${u} meters of golden horizon, and great company.`
          : template === "grand_invitation"
            ? `${km} kilometers between sunlit ridges, vineyards, and open mountain roads — ${u} meters of climbing towards extraordinary memories.`
            : `Beautiful roads. Great company. Extraordinary memories — ${km} kilometers and ${u} meters of sunlit mountain climbs.`;
    return {
      headline: clip(headline, HEADLINE_MAX),
      description: clip(description, DESCRIPTION_MAX),
    };
  }
  if (he) {
    const scenery = place ? `נופי ${place} עוצרי נשימה` : "נופים עוצרי נשימה";
    description =
      km && up
        ? `${km} ק״מ של ${scenery} ו-${up.toLocaleString("en-US")} מטר טיפוס אל רגעים בלתי נשכחים.`
        : km
          ? `${km} ק״מ של ${scenery} אל רגעים בלתי נשכחים.`
          : up
            ? `${up.toLocaleString("en-US")} מטר טיפוס אל נופים בלתי נשכחים.`
            : "דרכים יפות. חברה מעולה. זיכרונות יוצאי דופן.";
  } else {
    const scenery = place ? `breathtaking ${place} scenery` : "breathtaking scenery";
    description =
      km && up
        ? `${km} kilometers of ${scenery} and ${up.toLocaleString("en-US")} meters of climbing towards unforgettable views.`
        : km
          ? `${km} kilometers of ${scenery} towards unforgettable views.`
          : up
            ? `${up.toLocaleString("en-US")} meters of climbing towards unforgettable views.`
            : "Beautiful roads. Great company. Extraordinary memories.";
  }
  return {
    headline: clip(headline, HEADLINE_MAX),
    description: clip(description, DESCRIPTION_MAX),
  };
}

export function generateText(
  facts: InvitationFacts,
  locale: InvitationLocale,
  seed = 0,
  template: TemplateId = "italian_escape",
): GeneratedText {
  if (seed === 0) return stitchText(facts, locale, template);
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
