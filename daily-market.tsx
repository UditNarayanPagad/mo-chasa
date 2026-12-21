import { useState, useEffect, useRef } from "react";
import { Copy } from "lucide-react";
import { Google } from "./search";
import { ogd, reportsFromFile } from "./mandi.mjs";
import { labels } from "./labels";

const ist = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
export function DailyMarket({
  t,
  publish,
  busy,
}: {
  t: (key: string) => string;
  publish: (reports: object[]) => void;
  busy: boolean;
}) {
  const [day, setDay] = useState(ist);
  const [area, setArea] = useState("");
  const [notice, setNotice] = useState("");
  const [raw, setRaw] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const update = () => setDay(ist());
    const timer = setInterval(update, 30000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  const date = day.split("-").reverse().join("/");
  const search = [
    "Odisha",
    area.trim(),
    "AGMARKNET mandi modal prices per quintal",
    date,
    "(site:data.gov.in OR site:agmarknet.gov.in)",
  ]
    .filter(Boolean)
    .join(" ");
  const prompt = `Find verified AGMARKNET daily mandi prices for Odisha${area.trim() ? " (filter: " + area.trim() + ")" : ""} for arrival date ${date} IST only. Use the official Directorate of Marketing & Inspection dataset at https://${ogd} under GODL India.
Return only valid JSON with up to 50 distinct records in this format:
{"records":[{"state":"Odisha","district":"<district>","market":"<mandi>","commodity":"<crop>","variety":"<variety>","grade":"<grade>","arrival_date":"${date}","modal_price":"<positive number>"}]}
Replace placeholders with exact source values. Omit variety and grade if missing. Use DD/MM/YYYY and the modal price in INR per quintal, digits and decimal point only. Exclude minimum, maximum, retail and per-kg prices. Never estimate, invent, or substitute older data. If no verified records are accessible, return {"records":[]}. No Markdown or commentary.`;
  useEffect(() => setNotice(""), [prompt]);
  let reports: ReturnType<typeof reportsFromFile> = [];
  if (raw.trim())
    try {
      const body = JSON.parse(raw);
      if (
        !Array.isArray(body?.records) ||
        !body.records.every(
          (r: any) =>
            r?.state === "Odisha" &&
            r.arrival_date === date &&
            r.modal_price != null,
        )
      )
        throw Error();
      reports = reportsFromFile("market", body, day);
    } catch {}
  return (
    <section className="dailyMarket">
      <strong>
        {t("dailyPrices")} · {date} IST
      </strong>
      <label>
        {t("marketFilter")}
        <input
          value={area}
          maxLength={80}
          onChange={(e) => setArea(e.target.value)}
          placeholder="Cuttack, Paddy"
        />
      </label>
      <label>
        {t("marketFormat")}
        <textarea ref={box} readOnly rows={7} value={prompt} />
      </label>
      <div className="filters">
        <button
          type="button"
          className="solid"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prompt);
              setNotice("promptDone");
            } catch {
              box.current?.focus();
              box.current?.select();
              setNotice("manualCopy");
            }
          }}
        >
          <Copy size={16} />
          {t("copyPrompt")}
        </button>
        <Google t={t} query={search} />
        <a target="_blank" rel="noopener noreferrer" href={"https://" + ogd}>
          data.gov.in ↗
        </a>
      </div>
      {notice && <small role="status">{t(notice)}</small>}
      <p>{t("mandiFile")}</p>
      <label>
        {t("pasteDaily")}
        <textarea
          rows={3}
          value={raw}
          maxLength={64000}
          placeholder='{"records":[…]}'
          onChange={(e) => setRaw(e.target.value)}
        />
      </label>
      {raw.trim() && !reports.length && (
        <small role="alert">{t("checkDaily")}</small>
      )}
      {!!reports.length && (
        <>
          <div className="dailyReview">
            {reports.map((r, i) => (
              <p key={i}>
                {r.location} · {r.name} · ₹{r.price} · {r.date}
              </p>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (ist() !== day) {
                setDay(ist());
                return;
              }
              if (confirm(t("publish") + " " + reports.length + "?"))
                publish(reports);
            }}
          >
            {t("publish")} ({reports.length})
          </button>
        </>
      )}
    </section>
  );
}
Object.assign(labels, {
  dailyPrices: "Today's mandi prices|ଆଜିର ମଣ୍ଡି ଦର|आज के मंडी भाव",
  marketFilter:
    "District, market or crop (optional)|ଜିଲ୍ଲା, ମଣ୍ଡି ବା ଫସଲ (ଇଚ୍ଛାଧୀନ)|जिला, मंडी या फसल (वैकल्पिक)",
  marketFormat:
    "Daily prompt and JSON format|ଦୈନିକ ପ୍ରମ୍ପ୍ଟ ଓ JSON ଫର୍ମାଟ୍|दैनिक प्रॉम्प्ट और JSON प्रारूप",
  copyPrompt: "Copy prompt|ପ୍ରମ୍ପ୍ଟ କପି କରନ୍ତୁ|प्रॉम्प्ट कॉपी करें",
  promptDone: "Prompt copied|ପ୍ରମ୍ପ୍ଟ କପି ହେଲା|प्रॉम्प्ट कॉपी हुआ",
  manualCopy:
    "Text selected. Use Copy on your device.|ଲେଖା ବାଛିଛନ୍ତି। କପି କରନ୍ତୁ।|चुना हुआ टेक्स्ट कॉपी करें।",
  pasteDaily:
    "Paste today's JSON to review, or upload a file below|ଯାଞ୍ଚ ପାଇଁ ଆଜିର JSON ପେଷ୍ଟ କରନ୍ତୁ ବା ଫାଇଲ ଦିଅନ୍ତୁ|आज का JSON पेस्ट करके जाँचें या फ़ाइल डालें",
  checkDaily:
    "No valid batch. Check the format, Odisha, today's date and positive modal prices.|ଫର୍ମାଟ୍, ଓଡ଼ିଶା, ଆଜିର ତାରିଖ ଓ ଦର ଯାଞ୍ଚ କରନ୍ତୁ।|प्रारूप, ओडिशा, आज की तारीख और भाव जाँचें।",
});
