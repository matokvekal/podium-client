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

export interface ResolvedInvitation {
  template: Template;
  image: GalleryImage;
  headline: string;
  description: string;
  locale: InvitationLocale;
  seed: number;
  /** "Saturday, 19 Sep · 08:00" or null. */
  when: string | null;
  place: string | null;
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
    headline: cfg.headline ?? auto.headline,
    description: cfg.description ?? auto.description,
    locale,
    seed,
    when: whenText(facts.startsAt, locale),
    place: facts.location?.trim() || null,
    stats,
  };
}

/** True when the organizer has customized anything (so "Reset to automatic" is meaningful). */
export function isCustomized(config: InvitationConfig | null | undefined): boolean {
  if (!config) return false;
  return Object.keys(config).some((k) => k !== "v");
}
