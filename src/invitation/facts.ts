import type { InvitationConfig, InvitationFacts } from "./types";
import type { InvitationWeather } from "./weather";

/** The slice of a ride (summary or detail) the invitation reads — everything optional. */
export interface InvitationSource {
  id: string;
  code: string;
  name: string;
  startsAt?: string | null;
  location?: string | null;
  region?: string | null;
  country?: string | null;
  distanceKm?: number | null;
  elevationGain?: number | null;
  activityType?: string | null;
  invitationConfig?: InvitationConfig | null;
  weather?: InvitationWeather | null;
}

export function invitationFacts(e: InvitationSource): InvitationFacts {
  return {
    name: e.name,
    code: e.code,
    startsAt: e.startsAt ?? null,
    location: e.location ?? null,
    region: e.region ?? null,
    country: e.country ?? null,
    distanceKm: e.distanceKm ?? null,
    elevationGain: e.elevationGain ?? null,
    activityType: e.activityType ?? null,
    weather: e.weather ?? null,
  };
}
