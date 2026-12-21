import { Google } from "./search";
import { guide } from "./supplies.mjs";
import { readList, setPref } from "./storage";
import { useEffect, useRef, useState } from "react";
import { Square, Volume2, ArrowRight, Heart } from "lucide-react";
import { labels } from "./labels";
import {
  matches,
  Picture,
  photoFor,
  productName,
  cropFor,
  type Row,
} from "./resources";
type T = (s: string) => string;
type Open = (k: string, r?: Row) => void;
export function Reader({ t, context }: { t: T; context: string }) {
  const [active, set] = useState(false);
  const [error, warn] = useState(false);
  const serial = useRef(0);
  function stop() {
    serial.current++;
    set(false);
    window.speechSynthesis?.cancel();
  }
  useEffect(() => {
    warn(false);
    set(false);
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      serial.current++;
      window.speechSynthesis?.cancel();
    };
  }, [context]);
  if (!("speechSynthesis" in window)) return null;
  function play() {
    if (active) return stop();
    stop();
    warn(false);
    const key = serial.current;
    const privateBlock = document.querySelector<HTMLElement>("[data-private]");
    if (privateBlock) privateBlock.hidden = true;
    const text = document.getElementById("screen")!.innerText;
    if (privateBlock) privateBlock.hidden = false;
    const lines = text
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .flatMap((line) => line.match(/.{1,160}(?:\s|$)|.{1,160}/gu) || []);
    function next() {
      if (serial.current !== key) return;
      const line = lines.shift();
      if (!line) return set(false);
      const u = new SpeechSynthesisUtterance(line);
      u.lang = document.documentElement.lang + "-IN";
      u.onend = next;
      u.onerror = () => {
        if (key === serial.current) {
          warn(true);
          set(false);
        }
      };
      speechSynthesis.speak(u);
    }
    set(true);
    next();
  }
  return (
    <div className={active ? "reader speaking" : "reader"}>
      <button onClick={play}>
        {active ? (
          <Square fill="currentColor" size={17} />
        ) : (
          <Volume2 size={18} />
        )}
        {t(active ? "stop" : "read")}
      </button>
      {error && <small role="status">{t("noVoice")}</small>}
    </div>
  );
}
export function Catalogue({
  chosenProduct,
  rows,
  brand,
  t,
  cat,
  setCat,
  q,
  onSearch,
  open,
}: {
  chosenProduct?: number;
  rows: Row[];
  brand: Row;
  t: T;
  cat: string;
  setCat: (s: string) => void;
  q: string;
  onSearch: (s: string) => void;
  open: Open;
}) {
  const sections = [
    "fert",
    "seed",
    "equipment",
    "partSale",
    "other",
    "machine",
  ];
  const [stockOnly, stock] = useState(false);
  const [saved, save] = useState(() => readList<number>("shop.saved"));
  const [only, showSaved] = useState(false);
  const [max, limit] = useState("");
  const [compare, choose] = useState<number[]>([]);
  const selected = rows.filter((r) => compare.includes(Number(r.id)));
  function favourite(id: number) {
    const next = saved.includes(id)
      ? saved.filter((n) => n !== id)
      : [...saved, id];
    if (!setPref("shop.saved", JSON.stringify(next)))
      return alert(t("storageBlocked"));
    save(next);
  }
  const shown = rows.filter(
    (r) =>
      (!chosenProduct || chosenProduct === r.id) &&
      (cat === "all" || cat === r.category) &&
      (!stockOnly || Number(r.stock) > 0) &&
      (!only || saved.includes(Number(r.id))) &&
      (!max || Number(r.price) <= Number(max)) &&
      matches(
        q,
        r.name,
        productName(r),
        labels[r.category],
        r.pack,
        r.description,
        guide(r).use,
        guide(r).crops,
        cropFor(String(r.name))?.slice(1, 3) || "",
        r.category === "machine" ? labels.rentals : "",
      ),
  );
  return (
    <>
      <div className="bar">
        <input
          type="search"
          aria-label={t("search")}
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t("findProduct")}
        />
        <label>
          <input
            type="checkbox"
            checked={stockOnly}
            onChange={(e) => stock(e.target.checked)}
          />
          {t("inStock")}
        </label>
      </div>
      <div className="filters">
        {["all", ...sections].map((k) => (
          <button
            key={k}
            aria-pressed={cat === k}
            className={cat === k ? "solid" : ""}
            onClick={() => setCat(k)}
          >
            {t(k === "machine" ? "rentals" : k)}
          </button>
        ))}
      </div>
      <div className="filters">
        <button
          aria-pressed={only}
          onClick={() => showSaved(!only)}
          className={only ? "solid" : ""}
        >
          <Heart size={16} />
          {t("favourites")}
        </button>
        {rows.some((r) => r.price !== undefined) && (
          <input
            className="priceLimit"
            aria-label={t("maxPrice")}
            placeholder={t("maxPrice")}
            type="number"
            min="0"
            value={max}
            onChange={(e) => limit(e.target.value)}
          />
        )}
      </div>
      <small className="shopHint">{t("compareHint")}</small>
      {selected.length > 0 && (
        <section id="compare" className="comparison" tabIndex={-1}>
          <div className="line">
            <strong>
              {t("compareItems")} · {selected.length}/3
            </strong>
            <button onClick={() => choose([])}>{t("clearSelection")}</button>
          </div>
          <div className="compareColumns">
            {selected.map((r) => (
              <p key={r.id}>
                <strong>{t(productName(r))}</strong>
                <br />
                {r.availability === "ask" ? (
                  t("askPrice")
                ) : (
                  <>
                    ₹{r.price} /{" "}
                    {r.category === "machine" ? t("day") : r.pack || t("unit")}{" "}
                    · {t("stock")} {r.stock}
                  </>
                )}
                {r.availability === "ask" && r.pack && <span>{r.pack}</span>}
                <span>{t(String(r.category))}</span>
                {(guide(r).use || r.description) && (
                  <span>{t(guide(r).use || String(r.description))}</span>
                )}
                {guide(r).crops && <span>{t(guide(r).crops || "")}</span>}
                <button
                  onClick={() => choose(compare.filter((n) => n !== r.id))}
                >
                  {t("remove")}
                </button>
              </p>
            ))}
          </div>
        </section>
      )}
      {q.trim() && !shown.length && (
        <Google query={q.trim() + " agricultural uses Odisha"} t={t} />
      )}
      {!shown.length && (
        <p role="status">{t(rows.length ? "noMatch" : "noProducts")}</p>
      )}
      {sections.map((k) => {
        const items = shown
          .filter((r) => r.category === k)
          .sort(
            (a, b) =>
              Number(!!b.stock) - Number(!!a.stock) ||
              String(a.name).localeCompare(String(b.name)),
          );
        if (!items.length) return null;
        return (
          <section key={k}>
            <h2>
              {t(k === "machine" ? "rentals" : k)}{" "}
              <small>({items.length})</small>
            </h2>
            {k === "fert" && <p className="soilFirst">{t("soilFirst")}</p>}
            <div className="cards gallery">
              {items.map((r) => {
                const title = t(productName(r)),
                  info = guide(r),
                  ask = r.availability === "ask",
                  action = k === "machine" ? "booking" : "enquiry";
                return (
                  <article className="product" key={r.id}>
                    <div className="productArt">
                      <Picture index={photoFor(r)} alt={title} />
                      <button
                        aria-label={t("favourites") + " · " + title}
                        className="heart"
                        aria-pressed={saved.includes(Number(r.id))}
                        onClick={() => favourite(Number(r.id))}
                      >
                        <Heart
                          size={18}
                          fill={
                            saved.includes(Number(r.id))
                              ? "currentColor"
                              : "none"
                          }
                        />
                      </button>
                    </div>
                    <h3>{title}</h3>
                    {r.description && <p>{r.description}</p>}
                    {info.use && <p className="useLine">{t(info.use)}</p>}
                    {info.crops && (
                      <small className="cropFit">
                        <b>{t("cropExamples")}</b> · {t(info.crops)}
                      </small>
                    )}
                    {info.use && (
                      <Google
                        t={t}
                        query={
                          title +
                          (k === "fert"
                            ? " fertilizer uses crops soil test Odisha ICAR"
                            : " specifications farm use")
                        }
                      />
                    )}
                    {ask ? (
                      <p>{t("askPrice")}</p>
                    ) : (
                      <>
                        <div>
                          <strong>
                            ₹{Number(r.price).toLocaleString("en-IN")}
                          </strong>{" "}
                          / {k === "machine" ? t("day") : r.pack || t("unit")}
                        </div>
                        <small>
                          {r.stock ? t("stock") + " · " + r.stock : t("out")}
                        </small>
                      </>
                    )}
                    <label className="compareItem">
                      <input
                        type="checkbox"
                        checked={compare.includes(Number(r.id))}
                        disabled={
                          compare.length >= 3 && !compare.includes(Number(r.id))
                        }
                        onChange={(e) =>
                          choose(
                            e.target.checked
                              ? [...compare, Number(r.id)]
                              : compare.filter((n) => n !== r.id),
                          )
                        }
                      />
                      {t("compareItems")}
                    </label>
                    {compare.includes(Number(r.id)) && (
                      <button
                        className="compareJump"
                        onClick={() => {
                          document.getElementById("compare")?.focus();
                          document
                            .getElementById("compare")
                            ?.scrollIntoView({ block: "center" });
                        }}
                      >
                        {t("compareItems")} · {selected.length}/3 ↑
                      </button>
                    )}
                    {brand.phone && (
                      <div className="contact">
                        <a href={"tel:+91" + brand.phone}>{t("phone")}</a> ·{" "}
                        <a
                          target="_blank"
                          rel="noreferrer"
                          href={
                            "https://wa.me/91" +
                            brand.whatsapp +
                            "?text=" +
                            encodeURIComponent(t("askPrice") + " · " + title)
                          }
                        >
                          WhatsApp
                        </a>
                      </div>
                    )}
                    <button
                      className="solid"
                      disabled={k === "machine" && !ask && !r.stock}
                      onClick={() =>
                        open(action, { product: r.id, name: title })
                      }
                    >
                      {t(action)}
                      <ArrowRight size={16} />
                    </button>
                    {k !== "machine" &&
                      r.reservable === "on" &&
                      Number(r.stock) > 0 && (
                        <button
                          onClick={() =>
                            open("reservation", {
                              product: r.id,
                              name: title,
                              price: r.price,
                              pack: r.pack,
                              quantity: 1,
                              stock: r.stock,
                              revision: r.revision,
                            })
                          }
                        >
                          {t("reservation")}
                        </button>
                      )}
                  </article>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

const num = (n: number) =>
  n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export const balance = (entries: Row[]) =>
  entries.reduce(
    (n, r) => n + Number(r.amount) * (r.type === "cost" ? -1 : 1),
    0,
  );
export function FarmCard({
  row: r,
  t,
  list,
  open,
  show,
  remove,
  today,
}: {
  row: Row;
  t: T;
  list: (s: string) => Row[];
  open: Open;
  show: (k: string) => void;
  remove: () => void;
  today: string;
}) {
  const linked = (k: string) => list(k).filter((x) => x.fieldId === r.id);
  const spend = linked("expense"),
    tasks = linked("task")
      .filter((x) => x.status === "planned")
      .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const entries = linked("activity").sort((a, b) =>
    String(b.date).localeCompare(String(a.date)),
  );
  const elapsed = (Date.parse(today) - Date.parse(String(r.date))) / 86400000;
  const duration =
    (Date.parse(String(r.target)) - Date.parse(String(r.date))) / 86400000;
  const guide = cropFor(String(r.crop));
  const cost = Math.abs(balance(spend.filter((row) => row.type === "cost")));
  const remaining = Number(r.budget) - cost;
  const yieldKg = entries
    .filter((e) => e.event === "harvest" && e.measure === "kg")
    .reduce((n, e) => n + Number(e.quantity || 0), 0);
  return (
    <article className="farmCard">
      <div className="farmName">
        <Picture index={guide?.[0] ?? 24} alt={String(r.crop)} />
        <div>
          <small>{r.location}</small>
          <h2>{r.name}</h2>
          {r.crop} {r.variety} · {r.area} {t("acres")}
        </div>
      </div>
      <p>
        {elapsed >= 0 ? t("age") + " · " + elapsed : t("planned")} · {t("sown")}{" "}
        {r.date}
      </p>
      {r.target && (
        <>
          <progress max={Math.max(duration, 1)} value={Math.max(elapsed, 0)} />
          <div>
            {t("target")} · {r.target}
          </div>
        </>
      )}
      <p>{[r.soilType, r.waterSource, r.notes].filter(Boolean).join(" · ")}</p>
      <div className="metrics">
        {[
          ["task", tasks.length],
          ["activity", entries.length],
          ["expense", "₹" + num(balance(spend))],
        ].map(([k, v]) => (
          <button key={k} onClick={() => show(String(k))}>
            <strong>{v}</strong>
            {t(k === "expense" ? "balance" : String(k))}
          </button>
        ))}
      </div>
      {r.budget || cost > 0 ? (
        <div className="budgetLine">
          <div>
            {t("costPerAcre")} · ₹{num(cost / Number(r.area))}
          </div>
          {r.budget && (
            <>
              <progress
                aria-label={t("budget")}
                value={cost}
                max={Number(r.budget)}
              />
              <strong className={remaining < 0 ? "danger" : ""}>
                {t(remaining < 0 ? "overBudget" : "remaining")} · ₹
                {num(Math.abs(remaining))}
              </strong>
              <small>
                ₹{num(cost)} / ₹{num(Number(r.budget))}
              </small>
            </>
          )}
        </div>
      ) : null}
      {yieldKg > 0 && (
        <p>
          {t("harvest")} · {num(yieldKg)} kg · {num(yieldKg / Number(r.area))}{" "}
          kg/{t("acres")}
        </p>
      )}
      {tasks[0] && (
        <p>
          {t("next")} · {tasks[0].date} · {tasks[0].name}
        </p>
      )}
      {entries[0] && (
        <p>
          {t("lastEntry")} · {entries[0].date} · {entries[0].name}
        </p>
      )}
      {guide && <p className="advice">{t(guide[3])}</p>}
      <div className="filters">
        {["activity", "task", "expense"].map((k) => (
          <button key={k} onClick={() => open(k, { fieldId: r.id })}>
            + {t(k)}
          </button>
        ))}
      </div>
      <button className="solid" onClick={() => show("weather")}>
        {t("weather")}
      </button>
      <button onClick={() => open("farm", r)}>{t("edit")}</button>
      <button onClick={remove}>{t("remove")}</button>
    </article>
  );
}
export function Compare({ t }: { t: T }) {
  const [prices, set] = useState(["", "", "", ""]);
  const net = (i: number) =>
    prices[i] && prices[i + 1]
      ? "₹" + num(Number(prices[i]) - Number(prices[i + 1]))
      : "–";
  return (
    <details>
      <summary>{t("compare")}</summary>
      <p>{t("netHint")}</p>
      <div className="split">
        {["A", "B"].map((x, i) => (
          <section key={x}>
            <h3>
              {t("market")} {x}
            </h3>
            {["quote", "freight"].map((k, j) => (
              <label key={k}>
                {t(k)}
                <input
                  type="number"
                  min={0}
                  value={prices[i * 2 + j]}
                  onChange={(e) => {
                    const copy = [...prices];
                    copy[i * 2 + j] = e.target.value;
                    set(copy);
                  }}
                />
              </label>
            ))}
            <output>{net(i * 2)}</output>
          </section>
        ))}
      </div>
    </details>
  );
}
