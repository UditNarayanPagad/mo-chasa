import { getPref, setPref } from "./storage";
import { useEffect, useState, useMemo } from "react";
import {
  ArrowRight,
  Moon,
  Cloud,
  CloudRain,
  CloudLightning,
  CloudSun,
  Sun,
  LocateFixed,
  RefreshCw,
  Droplets,
  Wind,
  MapPin,
} from "lucide-react";
import { forecast, metURL } from "./forecast.mjs";
import { Picture } from "./resources";
import { directory, nearestTown, type Town } from "./places";
type Weather = ReturnType<typeof forecast>;
type Translate = (s: string) => string;
const capital: Town = ["Bhubaneswar", "Odisha", 20.272, 85.834];
const aliases: Record<string, string> = {
  bbsr: "Bhubaneswar",
  bhubaneshwar: "Bhubaneswar",
  berhampur: "Brahmapur",
  raurkela: "Rourkela",
  kendrapara: "Kendraparha",
  konark: "Konarka",
  keonjhar: "Keonjhargarh",
  nabarangpur: "Nowrangapur",
  jagatsinghpur: "Jagatsinghapur",
  malkangiri: "Malakanagiri",
  boudh: "Baud",
  sundargarh: "Sundergarh",
  bolangir: "Balangir",
  ଭୁବନେଶ୍ୱର: "Bhubaneswar",
  ଭୁବନେଶ୍ବର: "Bhubaneswar",
  भुवनेश्वर: "Bhubaneswar",
  କଟକ: "Cuttack",
  ପୁରୀ: "Puri",
  पुरी: "Puri",
  ସମ୍ବଲପୁର: "Sambalpur",
  ବ୍ରହ୍ମପୁର: "Brahmapur",
  ବାଲେଶ୍ୱର: "Balasore",
};
const match = (s: string) =>
  (Object.hasOwn(aliases, s.toLowerCase().trim())
    ? aliases[s.toLowerCase().trim()]
    : s
  )
    .toLowerCase()
    .trim();
const cacheKey = (p: Town) => "met:" + p.slice(2, 4).join(",");
function initialTown(): Town {
  try {
    return JSON.parse(getPref("town") || "null") || capital;
  } catch {
    return capital;
  }
}
function read(p: Town) {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey(p)) || "null");
    if (saved)
      return { data: forecast(saved.raw), expires: Number(saved.expires) };
  } catch {}
}
const stamp = (time: number, lang: string) =>
  new Date(time).toLocaleString(lang, {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    day: "numeric",
    month: "short",
  });
export function WeatherPanel({
  t,
  place = "",
  mini,
  expand,
}: {
  t: Translate;
  place?: string;
  mini?: boolean;
  expand?: () => void;
}) {
  const [town, select] = useState<Town>(initialTown),
    [query, setQ] = useState(""),
    [towns, setTowns] = useState<Town[]>([]);
  const [status, statusTo] = useState("loading"),
    [data, set] = useState<Weather>(),
    [reload, refresh] = useState(0),
    [gps, setGPS] = useState("");
  const search = useMemo(() => directory(towns), [towns]);
  const [limit, more] = useState(12);
  const [direct, allow] = useState(false);
  const lang = ["en", "or", "hi"][Number(getPref("lang") ?? 1)] || "en";
  const [name, region, lat, lon] = town;
  // An empty region keeps GPS coordinates out of saved towns and forecast caches.
  const nearby = useMemo(
    () => (region ? undefined : nearestTown(towns, lat, lon)),
    [region, towns, lat, lon],
  );
  const heading = region
    ? name + " · " + region
    : nearby
      ? t("nearPlace") + " " + nearby[0] + " · " + nearby[1]
      : t("currentPlace");
  const source = metURL(lat, lon);
  function choose(p: Town) {
    select([...p]);
    setQ("");
    setGPS("");
    set(undefined);
    statusTo("loading");
    if (p[1]) setPref("town", JSON.stringify(p));
  }
  useEffect(() => {
    if (!mini)
      Promise.all(
        ["/towns.json", "/odisha.json"].map((src) =>
          fetch(src)
            .then((r) => r.json())
            .catch(() => []),
        ),
      )
        .then(([cities, villages]) => cities.concat(villages))
        .then((all: Town[]) => {
          setTowns(all);
          if (place) {
            const options = directory(all)(match(place));
            const exact = options.filter(
              (x) => x[0].toLowerCase() === match(place),
            );
            const found =
              exact.length === 1
                ? exact[0]
                : options.length === 1
                  ? options[0]
                  : exact.find((x) => x[1] === "Odisha");
            if (found) choose(found);
            else {
              setQ(place);
              setGPS("noTown");
            }
          }
        })
        .catch(() => setGPS("noTown"));
  }, [mini, place]);
  useEffect(() => {
    if (place && !towns.length && !gps) return;
    const ctrl = new AbortController();
    const saved = region ? read(town) : undefined;
    set(saved?.data);
    if (saved && saved.expires > Date.now()) {
      statusTo("ready");
      return;
    }
    statusTo("loading");
    async function request() {
      try {
        const signal = AbortSignal.any([
          ctrl.signal,
          AbortSignal.timeout(10000),
        ]);
        const r = direct
          ? await fetch(source, { signal, credentials: "omit" })
          : await fetch("/api/weather?lat=" + lat + "&lon=" + lon, { signal });
        if (ctrl.signal.aborted) return;
        if (r.status === 429) {
          statusTo("rate");
          return;
        }
        if (!r.ok) throw Error();
        const raw = await r.json();
        const parsed = forecast(raw);
        if (ctrl.signal.aborted) return;
        set(parsed);
        statusTo("ready");
        if (!region) return;
        try {
          const keys = Object.keys(localStorage).filter((k) =>
            k.startsWith("met:"),
          );
          if (keys.length >= 6) localStorage.removeItem(keys[0]);
          localStorage.setItem(
            cacheKey(town),
            JSON.stringify({
              raw,
              expires: Math.max(
                Date.now() + 900000,
                Date.parse(r.headers.get("expires") || "") || 0,
              ),
            }),
          );
        } catch {}
      } catch {
        if (!ctrl.signal.aborted) statusTo("unavailable");
      }
    }
    request();
    return () => ctrl.abort();
  }, [
    town,
    reload,
    direct,
    towns.length > 0 && !!place,
    !!place && gps === "noTown",
  ]);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) refresh((v) => v + 1);
    };
    const timer = setInterval(update, 15 * 60e3);
    window.addEventListener("online", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", update);
    };
  }, []);
  const text = match(query),
    results = useMemo(
      () => [
        ...new Set([
          ...search(text),
          ...(text !== query.trim().toLowerCase() ? search(query) : []),
        ]),
      ],
      [search, text, query],
    );
  const now = data?.current,
    days = data?.days;
  if (mini) {
    const symbol = now?.symbol || "";
    const night = symbol.includes("_night");
    const condition = symbol.includes("thunder")
      ? "stormNow"
      : symbol.includes("rain") || now?.rain
        ? "rainNow"
        : symbol.includes("partly") || symbol.includes("fair")
          ? "partlyCloudy"
          : symbol.includes("cloud")
            ? "overcast"
            : symbol.includes("clear")
              ? "sunny"
              : "model";
    const SkyIcon =
      condition === "stormNow"
        ? CloudLightning
        : condition === "rainNow"
          ? CloudRain
          : condition === "overcast"
            ? Cloud
            : night
              ? Moon
              : condition === "sunny"
                ? Sun
                : CloudSun;
    return (
      <button type="button" className="weatherMini" onClick={expand}>
        <span className="city">
          <MapPin size={18} /> {heading}
        </span>
        {now && days ? (
          <>
            <span className="temp">
              <strong>{Math.round(now.temp)}°C</strong>
              <span>{t(condition)}</span>
              <span className="sky">
                <SkyIcon size={67} strokeWidth={1.7} />
              </span>
            </span>
            <span className="weatherNumbers">
              <span>
                <Droplets />
                {now.humidity != null ? Math.round(now.humidity) + "%" : "–"}
                <small>{t("humidity")}</small>
              </span>
              <span>
                <Wind />
                {now.wind ?? "–"} km/h<small>{t("windSpeed")}</small>
              </span>
              <span>
                <CloudRain />
                {days[0].rain ?? "–"} mm<small>{t("rainToday")}</small>
              </span>
            </span>
          </>
        ) : (
          <span className="noForecast">
            <CloudSun size={54} />
            <span>
              {t(status)}
              {status !== "loading" && <small>{t("weatherHelp")}</small>}
            </span>
          </span>
        )}
        <span className="forecastLink">
          {t("week")}
          <ArrowRight size={17} />
        </span>
        {now && (
          <small className="sourceLine">
            {status === "ready" ? "MET Norway" : t("cached")} ·{" "}
            {stamp(now.start, lang)} IST
          </small>
        )}
      </button>
    );
  }
  return (
    <section>
      <div className="town">
        <input
          type="search"
          aria-label={t("town")}
          placeholder={t("town")}
          value={query}
          onChange={(e) => {
            setQ(e.target.value);
            more(12);
            setGPS("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results.length === 1) choose(results[0]);
          }}
        />
        <button
          onClick={() => {
            setGPS("loading");
            navigator.geolocation
              ? navigator.geolocation.getCurrentPosition(
                  (pos) => {
                    const a = Number(pos.coords.latitude.toFixed(2)),
                      b = Number(pos.coords.longitude.toFixed(2));
                    if (a < 6 || a > 38 || b < 67 || b > 98)
                      return setGPS("noTown");
                    choose(["", "", a, b]);
                  },
                  () => setGPS("noGPS"),
                  { timeout: 10000 },
                )
              : setGPS("noGPS");
          }}
        >
          <LocateFixed />
          {t("gps")}
        </button>
      </div>
      {gps && <p role="status">{t(gps)}</p>}
      {text && (
        <div className="results">
          {results.slice(0, limit).map((p) => (
            <button key={p.join()} onClick={() => choose(p)}>
              {p[0]} · {p[1]}
              {p[4] && " · " + p[4]}
            </button>
          ))}
          {results.length > limit && (
            <button onClick={() => more(limit + 24)}>
              {t("more")} ({results.length - limit})
            </button>
          )}
          {!results.length && t("noTown")}
        </div>
      )}
      <div className="popular">
        {[
          capital,
          ["Cuttack", "Odisha", 20.465, 85.879] as Town,
          ["Puri", "Odisha", 19.798, 85.825] as Town,
          ["Sambalpur", "Odisha", 21.465, 83.976] as Town,
        ].map((p) => (
          <button
            key={p[0]}
            className={p[0] === name ? "active" : ""}
            onClick={() => choose(p)}
          >
            {p[0]}
          </button>
        ))}
      </div>
      <section className="forecast">
        {now && <Picture index="/weather.webp" alt="" />}
        <div>
          <h2>
            <MapPin /> {heading}
            {town[4] && " · " + town[4]}
          </h2>
          {town[4] && <p>{t(town[5] ? "pinEstimate" : "postalEstimate")}</p>}
          {now && (
            <>
              <strong>{Math.round(now.temp)}°C</strong> {t("model")} ·{" "}
              {stamp(now.start, lang)} IST
              <div className="measure">
                <span>
                  <Droplets />
                  {t("humidity")} {now.humidity ?? "–"}%
                </span>
                <span>
                  <Wind />
                  {now.wind ?? "–"} km/h
                </span>
                {now.uv != null && <span>UV {now.uv}</span>}
                {now.chance != null && (
                  <span>
                    {t("precipChance")} · {now.chance}% / {now.length}h
                  </span>
                )}
              </div>
            </>
          )}
          {status !== "ready" && (
            <p role="status">
              {t(status)} {data && t("cached")}
            </p>
          )}
          <button
            disabled={status === "loading"}
            onClick={() => refresh((v) => v + 1)}
          >
            <RefreshCw size={18} />
            {t("retry")}
          </button>
        </div>
      </section>
      {direct && (
        <button onClick={() => allow(false)}>{t("disableDirect")}</button>
      )}
      {status === "unavailable" && !direct && (
        <article className="fallback">
          <p>{t("privacy")}</p>
          <button
            className="solid"
            onClick={() => {
              allow(true);
              refresh((v) => v + 1);
            }}
          >
            {t("direct")}
          </button>{" "}
          <a rel="noreferrer" target="_blank" href="https://mausam.imd.gov.in/">
            {t("imd")}
          </a>
        </article>
      )}
      {(direct || status !== "unavailable") && (
        <a rel="noreferrer" target="_blank" href="https://mausam.imd.gov.in/">
          {t("imd")}
        </a>
      )}
      {days && data && (
        <>
          <h2>{t("week")}</h2>
          <p>{t("rainTotal")}</p>
          <div className="week">
            {days.map((d, i) => {
              const Icon = d.storm
                ? CloudLightning
                : d.rain
                  ? CloudRain
                  : d.cloud
                    ? CloudSun
                    : Sun;
              return (
                <article key={d.date}>
                  <strong>
                    {i === 0
                      ? t("today")
                      : new Date(d.date).toLocaleDateString(lang, {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          timeZone: "Asia/Kolkata",
                        })}
                  </strong>
                  <Icon size={32} color={d.rain ? "#1d6b91" : "#bd6400"} />
                  <div>
                    {Math.round(d.high)}° / {Math.round(d.low)}°
                  </div>
                  <span>{d.rain ?? "–"} mm</span>
                </article>
              );
            })}
          </div>
          <article>
            <h3>{t("farmCheck")}</h3>
            {t(days[0].storm ? "risk" : days[0].rain ? "drain" : "soilCheck")}
          </article>
          <details>
            <summary>{t("hourly")}</summary>
            {days
              .flatMap((d) => d.points)
              .filter(
                (h) => h.start >= now!.start && h.start < now!.start + 86400000,
              )
              .map((p) => (
                <div className="hour" key={p.start}>
                  {stamp(p.start, lang)} · {p.temp}°C · {p.rain ?? "–"} mm /{" "}
                  {p.length}h · {p.wind ?? "–"} km/h
                </div>
              ))}
          </details>
          <p>
            {t("issued")} {stamp(data.updated, lang)} IST ·{" "}
            <a href={source} target="_blank" rel="noreferrer">
              MET Norway
            </a>{" "}
            · {t("summary")} ·{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
          </p>
        </>
      )}
      <small>
        <a href="https://www.npmjs.com/package/india-pincode">
          Odisha · India Post / india-pincode
        </a>{" "}
        · {t("places")} · <a href="https://www.geonames.org/">GeoNames</a> /{" "}
        <a href="https://github.com/lutangar/cities.json">cities.json</a> ·{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
      </small>
    </section>
  );
}
