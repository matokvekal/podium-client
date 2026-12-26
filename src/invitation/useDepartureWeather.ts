/**
 * The departure-hour forecast for a ride's invitation, or null. Built on the ride page's own
 * wind forecast (same provider, same cache). A caller that already holds the route passes its
 * points; one that does not (sharing from the ride list) leaves them out and the route is read
 * here. Any failure just means no weather line.
 */

import { useEffect, useMemo, useState } from "react";
import { useWindForecast } from "../app/useWindForecast";
import { apiRequest } from "../lib/api-client";
import type { EventRoute } from "../lib/event-route";
import { estimateDurationMin } from "../lib/ride-duration";
import { departureWeather, type InvitationWeather } from "./weather";

const DAY_MS = 86_400_000;

export interface WeatherRide {
  id: string;
  startsAt?: string | null;
  durationMin?: number | null;
  distanceKm?: number | null;
}

/** Worth asking about: not over, and inside the provider's ~16 days. */
function inForecastRange(startsAt: string | null | undefined): boolean {
  const ahead = startsAt ? Date.parse(startsAt) - Date.now() : Number.NaN;
  return ahead > -DAY_MS && ahead < 16 * DAY_MS;
}

export function useDepartureWeather(
  ride: WeatherRide | null | undefined,
  knownPoints?: EventRoute["points"] | null,
): InvitationWeather | null {
  const [loaded, setLoaded] = useState<{ id: string; points: EventRoute["points"] } | null>(null);
  const wanted = ride && inForecastRange(ride.startsAt) ? ride : null;
  const fetchId = wanted && knownPoints === undefined ? wanted.id : null;

  useEffect(() => {
    if (!fetchId) return;
    let cancelled = false;
    void (async () => {
      try {
        const route = await apiRequest<{ points: EventRoute["points"] } | null>(
          `/events/${fetchId}/route`,
        );
        if (!cancelled && route) setLoaded({ id: fetchId, points: route.points });
      } catch {
        // No route, no access or offline: the invitation simply has no weather line.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchId]);

  const points = knownPoints ?? (loaded && loaded.id === wanted?.id ? loaded.points : null);
  const forecast = useWindForecast({
    eventId: wanted?.id,
    points,
    startsAt: wanted?.startsAt,
    durationMin:
      wanted?.durationMin ??
      estimateDurationMin({
        distanceKm: wanted?.distanceKm ?? null,
        climbM: null,
        activityType: null,
        terrainGrade: null,
        level: null,
        restStops: null,
      }) ??
      120,
  });
  const startsAt = wanted?.startsAt;
  return useMemo(
    () => (forecast && startsAt ? departureWeather(forecast.samples, startsAt) : null),
    [forecast, startsAt],
  );
}
