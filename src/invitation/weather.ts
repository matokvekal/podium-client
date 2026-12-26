/**
 * The forecast as the invitation prints it: one line about the departure hour. The numbers come
 * from the ride page's own wind forecast (lib/wind-forecast.ts); this file only picks and words
 * them. No sample near the start = no line.
 */

import { weatherCodeInfo, weatherIcon } from "../lib/weather-codes";
import type { WindSample } from "../lib/wind-model";
import type { InvitationLocale } from "./types";

export interface InvitationWeather {
  temperatureC: number | null;
  weatherCode: number | null;
  isDay: boolean | null;
  windSpeedKmh: number;
  /** Where the wind blows FROM, degrees from north. */
  windFromDeg: number;
}

const HOUR_MS = 60 * 60 * 1000;

export function departureWeather(
  samples: readonly WindSample[],
  startsAt: string,
): InvitationWeather | null {
  const startMs = Date.parse(startsAt);
  let best: WindSample | null = null;
  for (const s of samples)
    if (!best || Math.abs(s.timeMs - startMs) < Math.abs(best.timeMs - startMs)) best = s;
  if (!best || !(Math.abs(best.timeMs - startMs) <= HOUR_MS)) return null;
  return {
    temperatureC: best.temperatureC,
    weatherCode: best.weatherCode,
    isDay: best.isDay,
    windSpeedKmh: best.speedKmh,
    windFromDeg: best.directionDeg,
  };
}

const COMPASS = {
  en: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
  he: ["צפון", "צפון-מזרח", "מזרח", "דרום-מזרח", "דרום", "דרום-מערב", "מערב", "צפון-מערב"],
} as const;

/** weather-codes.ts has English labels only; a Hebrew poster needs its own words. */
const SKY_HE: Record<number, string> = {
  0: "בהיר",
  1: "בהיר ברובו",
  2: "מעונן חלקית",
  3: "מעונן",
  45: "ערפל",
  48: "ערפל",
  51: "טפטוף קל",
  53: "טפטוף",
  55: "טפטוף כבד",
  61: "גשם קל",
  63: "גשם",
  65: "גשם כבד",
  71: "שלג קל",
  73: "שלג",
  75: "שלג כבד",
  80: "ממטרים",
  81: "ממטרים",
  82: "ממטרים עזים",
  95: "סופת רעמים",
  96: "סופת רעמים וברד",
  99: "סופת רעמים וברד",
};

export function weatherLine(w: InvitationWeather, locale: InvitationLocale): string {
  const he = locale === "he";
  const known = w.weatherCode != null && SKY_HE[w.weatherCode] != null;
  const sky = known
    ? `${weatherIcon(w.weatherCode, w.isDay)} ${
        he ? SKY_HE[w.weatherCode as number] : weatherCodeInfo(w.weatherCode).label
      }`
    : null;
  const temp = w.temperatureC != null ? `${Math.round(w.temperatureC)}°C` : null;
  const from = COMPASS[locale][Math.round(w.windFromDeg / 45) % 8];
  const speed = Math.round(w.windSpeedKmh);
  const wind = he ? `רוח ${speed} קמ״ש מ${from}` : `Wind ${speed} km/h from ${from}`;
  return [sky, temp, wind].filter(Boolean).join(" · ");
}
