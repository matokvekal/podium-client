// A track's start -> a place name to SUGGEST as the meeting point (OpenStreetMap Nominatim, as the
// place search uses). Never applied by itself: the organizer confirms or replaces it. Any failure
// means "no suggestion". The server does the same for the agent API (lib/reverseGeocode.ts).

const REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";

export function placeName(body: {
  name?: string;
  address?: Record<string, string | undefined>;
}): string | null {
  const a = body.address ?? {};
  const spot = body.name || a.amenity || a.leisure || a.road;
  const town = a.village || a.town || a.city || a.suburb || a.hamlet || a.county;
  const parts = [...new Set([spot, town].filter((p): p is string => Boolean(p)))];
  return parts.length ? parts.join(", ").slice(0, 255) : null;
}

export async function reverseGeocode(
  lat: number,
  lon: number,
  language: "en" | "he",
  signal?: AbortSignal,
): Promise<string | null> {
  const query = new URLSearchParams({
    format: "jsonv2",
    lat: lat.toFixed(5),
    lon: lon.toFixed(5),
    zoom: "17",
    "accept-language": language,
  });
  try {
    const res = await fetch(`${REVERSE_URL}?${query}`, { signal });
    return res.ok ? placeName(await res.json()) : null;
  } catch {
    return null;
  }
}

export const startMapUrl = (lat: number, lon: number): string =>
  `https://www.openstreetmap.org/?mlat=${lat.toFixed(5)}&mlon=${lon.toFixed(5)}#map=17/${lat.toFixed(5)}/${lon.toFixed(5)}`;
