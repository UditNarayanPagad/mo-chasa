import { readList } from "./storage";
import { useState } from "react";
import { Picture, photoFor, matches } from "./resources";
import { Compare } from "./tools";
import { labels } from "./labels";

type Quote = {
  id: string;
  name: string;
  location: string;
  date: string;
  price: number;
  source: string;
};
type T = (k: string) => string;
export function Market({ q, t, today }: { q: string; t: T; today: string }) {
  const [quotes, set] = useState<Quote[]>(() => readList<Quote>("bids"));
  const [error, warn] = useState(false);
  const [open, show] = useState(false);
  function store(rows: Quote[]) {
    try {
      localStorage.bids = JSON.stringify(rows);
      set(rows);
      show(false);
      warn(false);
    } catch {
      warn(true);
    }
  }
  const shown = quotes
    .filter((r) => matches(q, r.location, r.date, r.name, r.source))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <div className="line">
        <h2>{t("myQuotes")}</h2>
        <button className="solid" onClick={() => show(!open)}>
          {t(open ? "cancel" : "addQuote")}
        </button>
      </div>
      {error && <p role="alert">{t("error")}</p>}
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            const value = (k: string) => String(d.get(k)).trim();
            if (!value("name") || !value("location") || !value("source"))
              return warn(true);
            store([
              {
                id: crypto.randomUUID(),
                name: value("name"),
                location: value("location"),
                source: value("source"),
                date: value("date"),
                price:
                  Number(value("price")) *
                  (value("measure") === "kg" ? 100 : 1),
              },
              ...quotes,
            ]);
          }}
        >
          <label>
            {t("crop")} · {t("variety")}
            <input name="name" required maxLength={100} />
          </label>
          <label>
            {t("mandi")}
            <input name="location" required maxLength={120} />
          </label>
          <label>
            {t("date")}
            <input
              type="date"
              name="date"
              required
              max={today}
              defaultValue={today}
            />
          </label>
          <label>
            {t("price")}
            <input
              name="price"
              required
              type="number"
              min="0"
              step="0.01"
              max="10000000"
            />
          </label>
          <select name="measure" aria-label={t("measure")}>
            <option value="q">₹ / {t("quintal")}</option>
            <option value="kg">₹ / kg</option>
          </select>
          <label>
            {t("source")}
            <input name="source" required maxLength={120} />
          </label>
          <button className="solid">{t("saveDevice")}</button>
        </form>
      )}
      {!quotes.length ? (
        <p>{t("quoteHint")}</p>
      ) : !shown.length ? (
        <p>{t("noMatch")}</p>
      ) : (
        <div className="cards gallery">
          {shown.map((r) => (
            <article key={r.id}>
              <Picture
                index={photoFor({ ...r, kind: "market" })}
                alt={r.name}
              />
              <h3>{r.name}</h3>
              <strong>
                ₹{Number(r.price.toFixed(2))} / {t("quintal")} · ₹
                {Number((r.price / 100).toFixed(2))} / kg
              </strong>
              <p>
                {r.location} · {r.date}
                <br />
                {t("source")} · {r.source}
              </p>
              <button
                onClick={() =>
                  confirm(t("remove") + "?") &&
                  store(quotes.filter((x) => x.id !== r.id))
                }
              >
                {t("remove")}
              </button>
            </article>
          ))}
        </div>
      )}
      <Compare t={t} />
    </>
  );
}
Object.assign(labels, {
  myQuotes: "My prices · this browser|ମୋ ଦର · ଏହି ବ୍ରାଉଜର|मेरे भाव · यह ब्राउज़र",
  addQuote: "Add price|ଦର ଯୋଡ଼ନ୍ତୁ|भाव जोड़ें",
  mandi: "Market & district|ବଜାର ଓ ଜିଲ୍ଲା|मंडी और जिला",
  quintal: "quintal|କ୍ୱିଣ୍ଟାଲ|क्विंटल",
  quoteHint:
    "Save dated offers from traders or official portals. They stay in this browser.|ବ୍ୟବସାୟୀ କିମ୍ବା ସରକାରୀ ଦର ତାରିଖ ସହ ଏହି ବ୍ରାଉଜରରେ ରଖନ୍ତୁ।|व्यापारी या सरकारी भाव तारीख के साथ इस ब्राउज़र में सहेजें।",
});
