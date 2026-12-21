import { type Row, Picture, cropFor } from "./resources";
import { labels } from "./labels";
import { Google } from "./search";
type T = (s: string) => string;
const indicators = ["spots", "bugs", "wilt", "recent", "wet", "wide"];
export function assessment(input: Row, t: T, today: string): Row {
  const { crop, fieldId, age, part, color, last } = input;
  const symptoms = indicators
    .filter((k) => input[k])
    .map(t)
    .join(", ");
  const findings = [
    input.bugs ? "pest" : "",
    input.wilt || input.wet ? "water" : "",
    input.spots ? "spot" : "",
    input.recent ? "afterRain" : "",
    input.wide ? "wholePlot" : "",
    !input.spots && !input.wilt && !input.bugs && !input.wet ? "scout" : "",
  ]
    .filter(Boolean)
    .map(t);
  return {
    name: String(crop),
    date: today,
    age,
    part,
    color,
    last,
    ...(symptoms ? { symptoms } : {}),
    ...(fieldId ? { fieldId } : {}),
    notes: [...findings, t("safe")].join(" "),
  };
}
export function ScanReport({ row: r, t }: { row: Row; t: T }) {
  const guide = cropFor(String(r.name));
  const search = [
    r.name,
    r.part,
    r.color,
    r.symptoms,
    "crop symptoms Odisha OUAT ICAR",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <section className="scanResult">
      <div className="farmName">
        <Picture index={guide?.[0] ?? 24} alt={String(r.name)} />
        <div>
          <small>
            {t("guidedTag")} · {r.date}
          </small>
          <h2>{r.name}</h2>
          {t("age")} · {r.age}
        </div>
      </div>
      <p>{[r.part, r.color, r.symptoms].filter(Boolean).join(" · ")}</p>
      <p>
        {t("last")} · {r.last}
      </p>
      <p className="advice">{r.notes}</p>
      {guide && <p>{t(guide[3])}</p>}
      <Google query={search} t={t} />
    </section>
  );
}
export function FieldDiary({
  farm,
  list,
  t,
  today,
  select,
  scan,
  task,
}: {
  farm: Row | undefined;
  list: (kind: string) => Row[];
  t: T;
  today: string;
  select: (id: string) => void;
  scan: () => void;
  task: (r: Row) => void;
}) {
  const farms = list("farm");
  if (!farms.length) return <p>{t("linkDiary")}</p>;
  if (!farm)
    return (
      <div className="filters">
        {farms.map((f) => (
          <button key={f.id} onClick={() => select(String(f.id))}>
            {f.name} · {f.crop}
          </button>
        ))}
      </div>
    );
  const linked = (kind: string) =>
    list(kind)
      .filter((r) => r.fieldId === farm.id)
      .sort(
        (a, b) =>
          String(b.date).localeCompare(String(a.date)) ||
          Number(b.id) - Number(a.id),
      );
  const activities = linked("activity"),
    checks = linked("assessment"),
    costs = linked("expense");
  const latest = activities.find((r) => r.growth);
  const next = linked("task")
    .filter((r) => r.status === "planned")
    .at(-1);
  const guide = cropFor(String(farm.crop));
  const age = Math.floor(
    (Date.parse(today) - Date.parse(String(farm.date))) / 86400000,
  );
  const total = (type: string) =>
    costs
      .filter((r) => r.type === type)
      .reduce((n, r) => n + Number(r.amount), 0);
  const yieldKg = activities
    .filter((r) => r.event === "harvest" && r.measure === "kg")
    .reduce((n, r) => n + Number(r.quantity || 0), 0);
  const info = [
    "date",
    "target",
    "soilType",
    "waterSource",
    "budget",
    "notes",
  ].filter((k) => farm[k]);
  const stats = [
    ["cost", "₹" + total("cost")],
    ["income", "₹" + total("income")],
    ["harvest", +yieldKg.toFixed(3) + " kg"],
  ];
  return (
    <article className="fieldOverview">
      <div className="farmName">
        <Picture index={guide?.[0] ?? 24} alt={String(farm.crop)} />
        <div>
          <small>
            {farm.location} · {farm.area} {t("acres")}
          </small>
          <h2>
            {farm.name} · {farm.crop}
          </h2>
          {[
            farm.variety,
            age >= 0 ? t("age") + " · " + age : t("planned"),
            latest?.growth,
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>
      <dl>
        {info.map((k) => (
          <div key={k}>
            <dt>{t(k === "date" ? "sown" : k)}</dt>
            <dd>{farm[k]}</dd>
          </div>
        ))}
      </dl>
      <div className="metrics totals">
        {stats.map(([key, value]) => (
          <div key={key}>
            {t(key)}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <small>{t("seasonTotals")}</small>
      {guide && <p className="advice">{t(guide[3])}</p>}
      {next && (
        <p>
          {t("next")} · {next.date} · {next.name}
        </p>
      )}
      {checks[0] && (
        <details>
          <summary>
            {t("assessment")} · {checks.length} · {checks[0].date}
          </summary>
          {checks.map((c) => (
            <p key={c.id}>
              {[c.date, c.name, c.symptoms, c.notes]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ))}
        </details>
      )}
      <div className="filters">
        <button onClick={scan}>
          {t("scan")} · {farm.crop}
        </button>
        <button onClick={() => task({ fieldId: farm.id })}>
          + {t("task")}
        </button>
      </div>
      <Google
        query={
          farm.crop + " crop growth stages cultivation calendar Odisha OUAT"
        }
        t={t}
      />
    </article>
  );
}
Object.assign(labels, {
  afterRain:
    "After rain, check drainage and look for new damage on the lower leaves.|ବର୍ଷା ପରେ ଜଳ ନିଷ୍କାସନ ଓ ତଳ ପତ୍ର ଯାଞ୍ଚ କରନ୍ତୁ।|बारिश के बाद निकास और निचली पत्तियाँ जाँचें।",
  wholePlot:
    "For widespread symptoms, record when they started and contact your KVK promptly.|ସାରା ଖେତରେ ଲକ୍ଷଣ ଥିଲେ ଆରମ୍ଭ ଦିନ ଲେଖି କୃଷି ବିଜ୍ଞାନ କେନ୍ଦ୍ର ସହ ସମ୍ପର୍କ କରନ୍ତୁ।|पूरे खेत में लक्षण हों तो शुरुआत की तारीख लिखें और कृषि विज्ञान केंद्र से संपर्क करें।",
  scout:
    "Inspect several plants, including leaf undersides and the root zone, and record changes.|କିଛି ଗଛର ପତ୍ର ତଳ ଓ ଚେର ଦେଖି ପରିବର୍ତ୍ତନ ଲେଖନ୍ତୁ।|कई पौधों की पत्तियों के नीचे और जड़ के पास बदलाव लिखें।",
  seasonTotals:
    "Full field history · income and costs from Expense book, harvest recorded in kg.|ସମ୍ପୂର୍ଣ୍ଣ ଜମି ତଥ୍ୟ · ଖର୍ଚ୍ଚ ଖାତାରୁ ଆୟ ବ୍ୟୟ ଓ କେଜିରେ ଅମଳ।|पूरे खेत का हिसाब · खर्च बही से आय और लागत, कटाई किलो में।",
  linkDiary:
    "Add a field in My farm to see crop age, tasks and expenses here.|ଏଠାରେ ଫସଲ ବୟସ, କାମ ଓ ଖର୍ଚ୍ଚ ଦେଖିବାକୁ ମୋ ଖେତରେ ଜମି ଯୋଡ଼ନ୍ତୁ।|फसल की उम्र, काम और खर्च देखने के लिए मेरे खेत में खेत जोड़ें।",
  symptoms: "Symptoms|ଲକ୍ଷଣ|लक्षण",
  growth: "Growth stage|ଫସଲ ଅବସ୍ଥା|विकास की अवस्था",
  material:
    "Seed, fertilizer or input used|ବ୍ୟବହୃତ ବିହନ, ସାର ବା ସାମଗ୍ରୀ|बीज, खाद या इस्तेमाल की सामग्री",
  conditions:
    "Weather and soil moisture|ପାଣିପାଗ ଓ ମାଟିର ଆର୍ଦ୍ରତା|मौसम और मिट्टी की नमी",
  labour: "Labour hours|ଶ୍ରମ ଘଣ୍ଟା|श्रम के घंटे",
  sowing: "Sowing|ବୁଣା|बुवाई",
  transplant: "Transplanting|ରୁଆ|रोपाई",
  weeding: "Weeding|ଘାସ ବଛା|निराई",
  spray: "Spraying|ସିଞ୍ଚନ|छिड़काव",
  scanPrivacy:
    "Works offline after the first visit. The photo stays on this page. The check uses your answers.|ଥରେ ଖୋଲିବା ପରେ ଅଫଲାଇନ୍‌ରେ ଚାଲେ। ଫଟୋ ଏହି ପୃଷ୍ଠାରେ ରହେ। ଉତ୍ତର ଆଧାରରେ ଯାଞ୍ଚ ହୁଏ।|पहली बार खोलने के बाद ऑफलाइन चलता है। फ़ोटो इसी पेज पर रहती है। जाँच आपके उत्तरों से होती है।",
});
