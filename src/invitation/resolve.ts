/**
 * Config + ride → exactly what is printed. The ONE place "automatic vs customized" is decided,
 * so the card, the editor and the PNG can never disagree.
 *
 * Precedence per field: the organizer's saved override, else the automatic value. Facts always
 * come from the ride.
 */

import { formatLocalTime } from "../lib/time";
import { generateText } from "./copy";
import { autoImage, type GalleryImage, galleryImage, getGallery } from "./gallery";
import { type Template, templateById } from "./templates";
import type { InvitationConfig, InvitationFacts, InvitationLocale } from "./types";
import { weatherLine } from "./weather";

export interface ResolvedInvitation {
  template: Template;
  image: GalleryImage;
  /** The ride's own name, exactly. */
  headline: string;
  subtitle: string;
  description: string;
  locale: InvitationLocale;
  seed: number;
  /** "Saturday, 19 Sep · 08:00" or null. */
  when: string | null;
  /** The weekday ("Saturday") and the clock time ("07:00") the Stitch templates print apart. */
  day: string | null;
  time: string | null;
  /** "85 km" / "1,250 m" — the ride's own numbers, printed on every template when known. */
  distanceText: string | null;
  climbText: string | null;
  place: string | null;
  /** "⛅ Partly cloudy · 18°C · Wind 12 km/h from NW", or null. */
  weatherText: string | null;
  stats: { label: string; value: string }[];
}

export function defaultLocale(): InvitationLocale {
  const lang = typeof navigator === "undefined" ? "en" : navigator.language || "en";
  return lang.toLowerCase().startsWith("he") ? "he" : "en";
}

function whenText(startsAt: string | null, locale: InvitationLocale): string | null {
  if (!startsAt) return null;
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return null;
  const tag = locale === "he" ? "he-IL" : "en-GB";
  const wd = new Intl.DateTimeFormat(tag, { weekday: "long" }).format(d);
  const day = new Intl.DateTimeFormat(tag, { day: "numeric" }).format(d);
  const mon = new Intl.DateTimeFormat(tag, { month: "short" }).format(d);
  return `${wd}, ${day} ${mon} · ${formatLocalTime(d)}`;
}

function dayTime(
  startsAt: string | null,
  locale: InvitationLocale,
): { day: string | null; time: string | null } {
  if (!startsAt) return { day: null, time: null };
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return { day: null, time: null };
  const tag = locale === "he" ? "he-IL" : "en-GB";
  return {
    day: new Intl.DateTimeFormat(tag, { weekday: "long" }).format(d),
    // 24-hour "07:00", as the approved designs print it.
    time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false }),
  };
}

export function resolveInvitation(
  facts: InvitationFacts,
  config: InvitationConfig | null | undefined,
  gallery: readonly GalleryImage[] = getGallery(),
): ResolvedInvitation {
  const cfg = config ?? {};
  const locale = cfg.locale ?? defaultLocale();
  const seed = cfg.textSeed ?? 0;
  const auto = generateText(facts, locale, seed);
  const he = locale === "he";
  const stats: ResolvedInvitation["stats"] = [];
  if (facts.distanceKm != null && facts.distanceKm > 0)
    stats.push({ label: he ? "ק״מ" : "km", value: String(Math.round(facts.distanceKm)) });
  if (facts.elevationGain != null && facts.elevationGain > 0)
    stats.push({
      label: he ? "טיפוס (מ׳)" : "climb (m)",
      value: String(Math.round(facts.elevationGain)),
    });
  return {
    template: templateById(cfg.template),
    image:
      galleryImage(cfg.imageId, gallery) ??
      autoImage(facts.region, facts.activityType, facts.code, gallery),
    headline: facts.name,
    subtitle: cfg.subtitle ?? cfg.headline ?? auto.subtitle,
    description: cfg.description ?? auto.description,
    locale,
    seed,
    when: whenText(facts.startsAt, locale),
    ...dayTime(facts.startsAt, locale),
    distanceText:
      facts.distanceKm != null && facts.distanceKm > 0
        ? `${Math.round(facts.distanceKm)} ${he ? "ק״מ" : "km"}`
        : null,
    climbText:
      facts.elevationGain != null && facts.elevationGain > 0
        ? `${Math.round(facts.elevationGain).toLocaleString("en-US")} ${he ? "מ׳" : "m"}`
        : null,
    place: facts.location?.trim() || null,
    weatherText: facts.weather ? weatherLine(facts.weather, locale) : null,
    stats,
  };
}

/** True when the organizer has customized anything (so "Reset to automatic" is meaningful). */
export function isCustomized(config: InvitationConfig | null | undefined): boolean {
  if (!config) return false;
  return Object.keys(config).some((k) => k !== "v");
}
