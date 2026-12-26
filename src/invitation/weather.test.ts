import { describe, expect, it } from "vitest";
import type { WindSample } from "../lib/wind-model";
import { departureWeather, weatherLine } from "./weather";

const sample = (iso: string, patch: Partial<WindSample> = {}): WindSample => ({
  timeMs: Date.parse(iso),
  speedKmh: 12.4,
  directionDeg: 315,
  gustKmh: null,
  temperatureC: 18.2,
  weatherCode: 2,
  isDay: true,
  ...patch,
});

describe("departureWeather", () => {
  const start = "2027-01-02T07:00:00Z";

  it("takes the hour nearest the start, not the first column of the strip", () => {
    const w = departureWeather(
      [sample("2027-01-02T06:00:00Z", { speedKmh: 3 }), sample(start, { speedKmh: 20 })],
      start,
    );
    expect(w?.windSpeedKmh).toBe(20);
  });

  it("is null with no sample within an hour of the start", () => {
    expect(departureWeather([sample("2027-01-02T10:00:00Z")], start)).toBeNull();
    expect(departureWeather([], start)).toBeNull();
  });
});

describe("weatherLine", () => {
  const w = departureWeather([sample("2027-01-02T07:00:00Z")], "2027-01-02T07:00:00Z");

  it("states sky, temperature, wind speed and direction", () => {
    expect(w && weatherLine(w, "en")).toBe("⛅ Partly cloudy · 18°C · Wind 12 km/h from NW");
    expect(w && weatherLine(w, "he")).toBe("⛅ מעונן חלקית · 18°C · רוח 12 קמ״ש מצפון-מערב");
  });

  it("leaves out what the provider did not send", () => {
    expect(
      weatherLine({ ...(w as NonNullable<typeof w>), weatherCode: null, temperatureC: null }, "en"),
    ).toBe("Wind 12 km/h from NW");
  });
});
