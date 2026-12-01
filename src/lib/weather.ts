/** 7-day jobsite forecast from Open-Meteo (free, no key). Location comes from the job's street address (ZIP, else city). */
export type WeatherDay = { date: string; code: number; hi: number; lo: number; rain: number | null };
export type JobWeather = { place: string; days: WeatherDay[] };

type Geo = { latitude: number; longitude: number; name: string };

async function geocode(q: string): Promise<Geo | null> {
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&countryCode=US&format=json`, { next: { revalidate: 60 * 60 * 24 * 30 } });
    if (!r.ok) return null;
    const g = (await r.json())?.results?.[0];
    return g && typeof g.latitude === "number" ? { latitude: g.latitude, longitude: g.longitude, name: g.name } : null;
  } catch { return null; }
}

/** "354 N Arno Way, Pacific Palisades, CA 90272" -> ZIP "90272", city "Pacific Palisades". */
export function addressParts(address: string) {
  const zip = address.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1] ?? address.match(/\b\d{5}\b(?!.*\b\d{5}\b)/)?.[0] ?? null;
  const segs = address.split(",").map((s) => s.trim()).filter(Boolean);
  const city = segs.length >= 3 ? segs[segs.length - 2] : segs.length === 2 ? segs[1].replace(/\b[A-Z]{2}\b.*$/, "").trim() : null;
  return { zip, city: city || null };
}

export async function getJobWeather(address: string | null | undefined): Promise<JobWeather | null> {
  if (!address) return null;
  const { zip, city } = addressParts(address);
  const geo = (zip && (await geocode(zip))) || (city && (await geocode(city))) || null;
  if (!geo) return null;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${geo.latitude}&longitude=${geo.longitude}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto&forecast_days=7`;
    const r = await fetch(u, { next: { revalidate: 60 * 30 } });
    if (!r.ok) return null;
    const d = (await r.json())?.daily;
    if (!d?.time?.length) return null;
    const days: WeatherDay[] = (d.time as string[]).map((date, i) => ({
      date, code: Number(d.weather_code?.[i] ?? 0),
      hi: Math.round(d.temperature_2m_max?.[i]), lo: Math.round(d.temperature_2m_min?.[i]),
      rain: d.precipitation_probability_max?.[i] ?? null,
    })).filter((x) => Number.isFinite(x.hi) && Number.isFinite(x.lo));
    return days.length ? { place: city || geo.name, days } : null;
  } catch { return null; }
}

/** WMO weather code -> short label + icon kind. */
export function describe(code: number): { label: string; icon: "sun" | "partly" | "cloud" | "fog" | "rain" | "storm" | "snow" } {
  if (code === 0) return { label: "Clear", icon: "sun" };
  if (code <= 2) return { label: "Partly cloudy", icon: "partly" };
  if (code === 3) return { label: "Cloudy", icon: "cloud" };
  if (code === 45 || code === 48) return { label: "Fog", icon: "fog" };
  if (code >= 95) return { label: "Thunderstorm", icon: "storm" };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", icon: "snow" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "rain" };
  if (code === 80) return { label: "Showers", icon: "rain" };
  if (code === 65 || code === 82) return { label: "Heavy rain", icon: "rain" };
  return { label: "Rain", icon: "rain" };
}
