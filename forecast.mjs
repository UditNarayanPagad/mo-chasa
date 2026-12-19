// Times are UTC instants. Assign each precipitation interval once, to its IST start day.
export const dayInIndia = (time) =>
  new Date(time + 19800000).toISOString().slice(0, 10);
export const metURL = (lat, lon) =>
  "https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=" +
  lat +
  "&lon=" +
  lon;
export function forecast(raw, now = Date.now()) {
  const series = raw?.properties?.timeseries;
  const updated = Date.parse(raw?.properties?.meta?.updated_at);
  if (
    !Array.isArray(series) ||
    !Number.isFinite(updated) ||
    updated < now - 36 * 36e5
  )
    throw Error("Forecast expired");
  const hours = [];
  let lastEnd = 0;
  for (const { time, data } of series) {
    const start = Date.parse(time),
      instant = data?.instant?.details;
    if (!Number.isFinite(start) || !Number.isFinite(instant?.air_temperature))
      continue;
    const length = data.next_1_hours ? 1 : data.next_6_hours ? 6 : 0;
    const period = data["next_" + length + "_hours"];
    const amount = period?.details?.precipitation_amount;
    const rain = start >= lastEnd && Number.isFinite(amount) ? amount : null;
    if (rain !== null) lastEnd = start + length * 36e5;
    hours.push({
      start,
      date: dayInIndia(start),
      length,
      rain,
      chance: period?.details?.probability_of_precipitation,
      temp: instant.air_temperature,
      humidity: instant.relative_humidity,
      wind: Number.isFinite(instant.wind_speed)
        ? Math.round(instant.wind_speed * 3.6)
        : null,
      uv: instant.ultraviolet_index_clear_sky,
      symbol: period?.summary?.symbol_code || "",
    });
  }
  const current = hours.reduce((a, b) =>
    Math.abs(b.start - now) < Math.abs(a.start - now) ? b : a,
  );
  if (Math.abs(current.start - now) > 6 * 36e5) throw Error("No current data");
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = dayInIndia(now + i * 864e5),
      points = hours.filter((h) => h.date === date);
    if (!points.length) throw Error("Incomplete week");
    const temps = points.map((h) => h.temp),
      totals = points.filter((h) => h.rain !== null);
    return {
      date,
      high: Math.max(...temps),
      low: Math.min(...temps),
      rain: totals.length
        ? Number(totals.reduce((s, h) => s + h.rain, 0).toFixed(1))
        : null,
      storm: points.some((h) => h.symbol.includes("thunder")),
      cloud: points.some((h) => h.symbol.includes("cloud")),
      points,
    };
  });
  return { updated, current, days };
}
