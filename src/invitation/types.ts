/**
 * The invitation designer's shared types. MIRROR of the server's invitationConfigSchema
 * (elnino-server/src/schemas/event.schemas.ts, stored in events.invitation_config — sql/062).
 *
 * The stored config holds ONLY overrides. Every key is optional and absent means "automatic";
 * it never holds a ride fact (date, distance, link …) — those are read from the ride each
 * time, so an edited ride can never show a stale invitation.
 */

export const TEMPLATE_IDS = [
  "italian_escape",
  "golden_morning",
  "grand_invitation",
  "the_experience",
] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type InvitationLocale = "he" | "en";

export interface InvitationConfig {
  v?: 1;
  template?: TemplateId;
  imageId?: string;
  /** Legacy (the title is now always the ride's name): an old value is shown as the subtitle. */
  headline?: string;
  subtitle?: string;
  description?: string;
  textSeed?: number;
  locale?: InvitationLocale;
}

import type { InvitationWeather } from "./weather";

export const SUBTITLE_MAX = 120;
export const DESCRIPTION_MAX = 280;

/** Everything about the ride the invitation prints. Always derived, never stored. */
export interface InvitationFacts {
  name: string;
  code: string;
  startsAt: string | null;
  location: string | null;
  /** Region key (lib/regions.ts) when known. */
  region: string | null;
  country: string | null;
  distanceKm: number | null;
  elevationGain: number | null;
  activityType: string | null;
  /** Forecast at departure, when there is one. */
  weather?: InvitationWeather | null;
}
