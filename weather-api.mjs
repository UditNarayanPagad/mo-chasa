import { metURL, forecast } from "./forecast.mjs";
import { setGlobalProxyFromEnv } from "node:http";
if (process.env.HTTPS_PROXY || process.env.https_proxy) setGlobalProxyFromEnv();
const cache = new Map(),
  pending = new Map();
let blockedUntil = 0,
  lastRequest = 0;
export async function weather(c) {
  const { lat, lon } = c.req.query();
  if (
    ![lat, lon].every((s) => /^\d{1,2}(\.\d{1,4})?$/.test(s)) ||
    +lat < 6 ||
    +lat > 38 ||
    +lon < 67 ||
    +lon > 98
  )
    return c.body(null, 400);
  const url = metURL(+lat, +lon),
    saved = cache.get(url);
  c.header("Cache-Control", "no-store");
  if (saved?.expires > Date.now()) {
    c.header("Expires", new Date(saved.expires).toUTCString());
    return c.json(saved.value);
  }
  if (pending.has(url)) {
    const value = await pending.get(url);
    return value ? c.json(value) : c.body(null, 503);
  }
  if (
    Date.now() < blockedUntil ||
    Date.now() - lastRequest < 150 ||
    pending.size >= 5
  )
    return c.body(null, 429);
  lastRequest = Date.now();
  const get = async () => {
    const headers = {
      "User-Agent": "MoChasa/1.0 github.com/UditNarayanPagad/mo-chasa",
    };
    if (saved?.modified) headers["If-Modified-Since"] = saved.modified;
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(6500),
    });
    if (res.status === 429) {
      blockedUntil = Date.now() + 15 * 60e3;
      throw Error("Rate limit");
    }
    if (!res.ok && res.status !== 304) throw Error("Weather unavailable");
    const value = res.status === 304 ? saved.value : await res.json();
    forecast(value);
    if (cache.size >= 80) cache.delete(cache.keys().next().value);
    cache.set(url, {
      value,
      modified: res.headers.get("last-modified") || saved?.modified,
      expires: Math.max(
        Date.now() + 15 * 60e3,
        Date.parse(res.headers.get("expires")) || 0,
      ),
    });
    return value;
  };
  const job = get()
    .catch(() => null)
    .finally(() => pending.delete(url));
  pending.set(url, job);
  const data = await job;
  if (data) c.header("Expires", new Date(cache.get(url).expires).toUTCString());
  return data
    ? c.json(data)
    : c.body(null, blockedUntil > Date.now() ? 429 : 503);
}
