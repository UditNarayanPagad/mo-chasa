import { Google } from "./search";
import { supplies } from "./supplies.mjs";
import { ogd } from "./mandi.mjs";
import { readList, setPref } from "./storage";
import { useState } from "react";
import { ExternalLink, Bookmark } from "lucide-react";
import { labels } from "./labels";

export type Row = Record<string, number | string>;
type T = (key: string) => string;
export function Picture({
  index,
  alt,
}: {
  index: number | string;
  alt: string;
}) {
  if (typeof index === "number" && index >= 36 && index <= 47)
    return (
      <div
        role={alt ? "img" : undefined}
        aria-label={alt || undefined}
        className="picture supplyArt"
      >
        <span
          style={{
            backgroundPosition:
              (((index - 36) % 4) * 100) / 3 +
              "% " +
              Math.floor((index - 36) / 4) * 50 +
              "%",
          }}
        />
      </div>
    );
  if (index === 28 || index === 29) index = "/weather.webp";
  if (typeof index === "string")
    return (
      <div className="picture">
        <img
          src={index}
          loading="lazy"
          alt={alt}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
    );
  const sheet = index < 16 ? "crops" : index < 32 ? "fields" : "harvest",
    n = index < 32 ? 4 : 2,
    i = index % 16;
  return (
    <div
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      className="picture"
    >
      <div
        style={{
          backgroundImage: "url(/" + sheet + ".webp)",
          backgroundSize: n * 100 + "%",
          backgroundPosition:
            ((i % n) * 100) / (n - 1) +
            "% " +
            (Math.floor(i / n) * 100) / (n - 1) +
            "%",
        }}
      />
    </div>
  );
}

export const crops: [number, string, string, string][] = [
  [
    0,
    "Paddy|ଧାନ|धान",
    "rice dhan",
    "Record transplanting dates, water depth and tiller counts in different patches.|ରୋପଣ ତାରିଖ, ପାଣିର ଗଭୀରତା ଓ ପିଲ ସଂଖ୍ୟା ଲେଖନ୍ତୁ।|रोपाई की तारीख, पानी की गहराई और कल्ले दर्ज करें।",
  ],
  [
    1,
    "Maize|ମକା|मक्का",
    "corn makka",
    "Look inside leaf whorls for holes or debris. Record how many plants are affected.|ପତ୍ରରେ କଣା ଓ ଆବର୍ଜନା ଦେଖନ୍ତୁ। ପ୍ରଭାବିତ ଗଛ ଗଣନ୍ତୁ।|पत्तियों के बीच छेद और मलबा देखें। प्रभावित पौधे गिनें।",
  ],
  [
    2,
    "Tomato|ଟମାଟୋ|टमाटर",
    "tamatar",
    "Compare fruit cracking and leaf spots with recent rain and watering records.|ଫଳ ଫାଟିବା ଓ ପତ୍ର ଦାଗ ସହ ବର୍ଷା ଓ ଜଳସେଚନ ତୁଳନା କରନ୍ତୁ।|फल फटना और पत्ती के धब्बे वर्षा व सिंचाई से मिलाएँ।",
  ],
  [
    3,
    "Mustard|ସୋରିଷ|सरसों",
    "sarson",
    "Check flower clusters for aphids and record visiting pollinators.|ଫୁଲରେ ଜଉ ପୋକ ଓ ପରାଗବାହୀ କୀଟ ଦେଖନ୍ତୁ।|फूलों पर माहू और परागण करने वाले कीट देखें।",
  ],
  [
    4,
    "Brinjal|ବାଇଗଣ|बैंगन",
    "eggplant baigan",
    "Check shoots for wilting and fruits for entry holes. Log both separately.|ଝାଉଁଳା ଡାଳ ଓ ଫଳର କଣା ଅଲଗା ଲେଖନ୍ତୁ।|मुरझाई टहनी और फलों के छेद अलग दर्ज करें।",
  ],
  [
    5,
    "Chilli|ଲଙ୍କା|मिर्च",
    "pepper chili",
    "Compare curled new leaves with older leaves. Inspect undersides for insects.|ନୂଆ ମୋଡ଼ା ପତ୍ର ଓ ପୁରୁଣା ପତ୍ର ତୁଳନା କରି ତଳେ ପୋକ ଦେଖନ୍ତୁ।|नई मुड़ी पत्तियों से पुरानी पत्तियाँ मिलाएँ और नीचे कीट देखें।",
  ],
  [
    6,
    "Potato|ଆଳୁ|आलू",
    "aloo",
    "Check ridges for exposed tubers and low patches for standing water.|ଖୋଲା ଆଳୁ ଓ ଜମା ପାଣି ଦେଖନ୍ତୁ।|खुले कंद और जमा पानी देखें।",
  ],
  [
    7,
    "Green gram|ମୁଗ|मूंग",
    "moong mung",
    "Mark patches of yellow mosaic patterns and track whether they spread.|ହଳଦିଆ ଛିଟ ଥିବା ସ୍ଥାନ ଚିହ୍ନିତ କରି ବିସ୍ତାର ଦେଖନ୍ତୁ।|पीले चितकबरे हिस्सों को चिह्नित कर फैलाव देखें।",
  ],
  [
    16,
    "Okra|ଭେଣ୍ଡି|भिंडी",
    "bhindi",
    "Record the first picking and compare tender pods with damaged ones.|ପ୍ରଥମ ତୋଳା ଓ କ୍ଷତିଗ୍ରସ୍ତ ଫଳ ଲେଖନ୍ତୁ।|पहली तुड़ाई और क्षतिग्रस्त फल दर्ज करें।",
  ],
  [
    17,
    "Sugarcane|ଆଖୁ|गन्ना",
    "cane",
    "Check gaps in rows and record fallen stalks after strong winds.|ଧାଡ଼ିର ଫାଙ୍କ ଓ ପବନ ପରେ ପଡ଼ିଥିବା ଆଖୁ ଲେଖନ୍ତୁ।|कतारों के खाली स्थान और हवा के बाद गिरे गन्ने दर्ज करें।",
  ],
  [
    18,
    "Groundnut|ଚିନାବାଦାମ|मूंगफली",
    "peanut",
    "During pod development, compare moisture at the soil surface and root zone.|ଫଳ ଧରିବା ସମୟରେ ମାଟି ଓ ଚେରର ଆର୍ଦ୍ରତା ତୁଳନା କରନ୍ତୁ।|फली बनते समय सतह और जड़ की नमी की तुलना करें।",
  ],
  [
    19,
    "Onion|ପିଆଜ|प्याज",
    "pyaz",
    "Look for silver streaks between leaves and note bulb size across the bed.|ପତ୍ରରେ ରୁପେଲି ଦାଗ ଓ ପିଆଜ ଆକାର ଲେଖନ୍ତୁ।|पत्तियों पर चाँदी जैसी धारियाँ और कंद का आकार दर्ज करें।",
  ],
  [
    32,
    "Black gram|ବିରି|उड़द",
    "urad",
    "Inspect flowers and pods for damage. Count plants with yellowed leaves.|ଫୁଲ ଓ ଛୁଇଁର କ୍ଷତି ଦେଖନ୍ତୁ। ହଳଦିଆ ପତ୍ର ଗଣନ୍ତୁ।|फूल और फली की क्षति देखें। पीली पत्ती वाले पौधे गिनें।",
  ],
  [
    33,
    "Ragi|ମାଣ୍ଡିଆ|रागी",
    "finger millet mandia",
    "Compare ear heads across the plot and record dark patches on the neck.|ଶିଷ ତୁଳନା କରି ଗଳାରେ କଳା ଦାଗ ଲେଖନ୍ତୁ।|बालियों की तुलना करके गर्दन पर काले धब्बे दर्ज करें।",
  ],
  [
    34,
    "Banana|କଦଳୀ|केला",
    "kela",
    "Mark leaning plants and check drainage around the base after rain.|ଢଳିଥିବା ଗଛ ଚିହ୍ନଟ କରି ବର୍ଷା ପରେ ନିଷ୍କାସନ ଦେଖନ୍ତୁ।|झुके पौधों को चिह्नित करें और बारिश के बाद निकास देखें।",
  ],
  [
    35,
    "Cauliflower|ଫୁଲକୋବି|फूलगोभी",
    "gobi",
    "Look inside folded leaves for caterpillars and track head size.|ମୋଡ଼ା ପତ୍ରରେ ଶୂକ ଦେଖି କୋବି ଆକାର ଲେଖନ୍ତୁ।|मुड़ी पत्तियों में इल्लियाँ देखें और फूल का आकार लिखें।",
  ],
];
export const products: [number, string][] = [
  ...supplies.map(([name], i): [number, string] => [36 + i, name]),
  [8, "Paddy seed|ଧାନ ବିହନ|धान बीज"],
  [9, "Maize seed|ମକା ବିହନ|मक्का बीज"],
  [10, "Mustard seed|ସୋରିଷ ବିହନ|सरसों बीज"],
  [11, "Tomato seed|ଟମାଟୋ ବିହନ|टमाटर बीज"],
  [12, "Compost|କମ୍ପୋଷ୍ଟ|कम्पोस्ट"],
  [13, "Urea|ୟୁରିଆ|यूरिया"],
  [20, "DAP|ଡିଏପି|डीएपी"],
  [21, "Potash|ପଟାସ|पोटाश"],
  [22, "Drip irrigation tube|ଡ୍ରିପ୍ ପାଇପ୍|ड्रिप पाइप"],
  [23, "Hand sickle|ଦାଆ|हँसिया"],
  [14, "Power tiller|ପାୱାର ଟିଲର|पावर टिलर"],
  [15, "Water pump|ପାଣି ପମ୍ପ|पानी पंप"],
];
export function productName(r: Row) {
  return (
    products.find(([, v]) => v.split("|").includes(String(r.name)))?.[1] ||
    String(r.name)
  );
}
const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFC")
    .replace(/[.,/|()_-]+/g, " ")
    .trim();
export function matches(q: string, ...values: unknown[]) {
  const hay = norm(values.flat(Infinity).join(" "));
  return norm(q)
    .split(/\s+/)
    .every(
      (word) =>
        hay.includes(word) ||
        (word.endsWith("s") &&
          word.length > 3 &&
          hay.includes(word.slice(0, -1))),
    );
}
export function cropFor(text: string) {
  const v = norm(text);
  return crops.find(([, name, alias]) =>
    [...name.split("|"), ...alias.split(" ")].some((word) =>
      (" " + v + " ").includes(" " + norm(word) + " "),
    ),
  );
}
export function photoFor(r: Row) {
  if (
    r.kind === "product" &&
    typeof r.imageUrl === "string" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/mo-products\/[a-f0-9-]+\.jpg$/.test(
      r.imageUrl,
    )
  )
    return r.imageUrl;
  if (typeof r.image === "number") return r.image;
  const n = String(r.name);
  const picture = products.find(([, v]) =>
    v.split("|").some((s) => n.toLowerCase().includes(s.toLowerCase())),
  );
  if (picture) return picture[0];
  if (r.category === "machine") return /pump/i.test(n) ? 15 : 14;
  if (r.category === "fert") return 13;
  return (
    cropFor(String(r.crop || n))?.[0] ??
    (r.kind === "market"
      ? 27
      : r.category === "seed"
        ? 8
        : r.category === "other"
          ? 23
          : 24)
  );
}
const schemes: [number, string, string, string][] = [
  [
    24,
    "PM-KISAN",
    "Farmer income support · Check beneficiary status and e-KYC.|ଚାଷୀ ଆୟ ସହାୟତା · ହିତାଧିକାରୀ ସ୍ଥିତି ଓ e-KYC ଦେଖନ୍ତୁ।|किसान आय सहायता · लाभार्थी स्थिति और e-KYC देखें।",
    "pmkisan.gov.in",
  ],
  [
    31,
    "CM-KISAN Odisha",
    "Odisha farmer support · Check registration and application status.|ଓଡ଼ିଶା ଚାଷୀ ସହାୟତା · ପଞ୍ଜୀକରଣ ଓ ଆବେଦନ ସ୍ଥିତି ଦେଖନ୍ତୁ।|ओडिशा किसान सहायता · पंजीकरण और आवेदन स्थिति देखें।",
    "cmkisan.odisha.gov.in",
  ],
  [
    28,
    "PMFBY · Fasal Bima",
    "Crop insurance · Check notified crops and district enrolment dates.|ଫସଲ ବୀମା · ଜିଲ୍ଲା ଓ ଫସଲର ତାରିଖ ଦେଖନ୍ତୁ।|फसल बीमा · जिला और फसल की तिथियाँ देखें।",
    "pmfby.gov.in",
  ],
  [
    26,
    "Soil Health Card|ମୃତ୍ତିକା ସ୍ୱାସ୍ଥ୍ୟ କାର୍ଡ|मृदा स्वास्थ्य कार्ड",
    "Soil testing · Find a lab or look up a card.|ମାଟି ପରୀକ୍ଷା · ଲାବ୍ କିମ୍ବା କାର୍ଡ ଖୋଜନ୍ତୁ।|मिट्टी जाँच · प्रयोगशाला या कार्ड खोजें।",
    "soilhealth.dac.gov.in",
  ],
  [
    25,
    "Krushak Odisha",
    "Farmer registration · Review or update your profile.|ଚାଷୀ ପଞ୍ଜୀକରଣ · ତଥ୍ୟ ସଂଶୋଧନ କରନ୍ତୁ।|किसान पंजीकरण · विवरण बदलें।",
    "krushak.odisha.gov.in",
  ],
  [
    14,
    "GO-SUGAM · Odisha",
    "Machinery and farm assistance · Browse current services and track applications.|ଯନ୍ତ୍ରପାତି ଓ କୃଷି ସହାୟତା · ସେବା ଓ ଆବେଦନ ଦେଖନ୍ତୁ।|मशीन और कृषि सहायता · सेवाएँ और आवेदन देखें।",
    "sugam.odisha.gov.in",
  ],
  [
    30,
    "PMKSY",
    "Irrigation programmes · Review water management guidance.|ଜଳସେଚନ ଯୋଜନା · ଜଳ ପରିଚାଳନା ଦେଖନ୍ତୁ।|सिंचाई योजनाएँ · जल प्रबंधन देखें।",
    "pmksy.gov.in",
  ],
  [
    0,
    "Food Odisha",
    "Paddy procurement · Review registration announcements.|ଧାନ କ୍ରୟ · ପଞ୍ଜୀକରଣ ସୂଚନା ଦେଖନ୍ତୁ।|धान खरीद · पंजीकरण सूचना देखें।",
    "foododisha.in",
  ],
  [
    31,
    "Kisan Credit Card · KCC",
    "Agricultural loans · Search KCC and check lender requirements.|କୃଷି ଋଣ · KCC ନିୟମ ଦେଖନ୍ତୁ।|कृषि ऋण · KCC की शर्तें देखें।",
    "www.myscheme.gov.in",
  ],
];
export const sources: Record<string, typeof schemes> = {
  scheme: schemes,
  alert: [
    [
      28,
      "IMD · Odisha",
      "Weather warnings and district forecasts|ପାଣିପାଗ ସତର୍କତା ଓ ଜିଲ୍ଲା ପୂର୍ବାନୁମାନ|मौसम चेतावनी और जिला पूर्वानुमान",
      "mausam.imd.gov.in/bhubaneswar/",
    ],
    [
      29,
      "SACHET · NDMA",
      "Official disaster alerts for your location|ବିପର୍ଯ୍ୟୟ ସତର୍କତା|आपदा चेतावनी",
      "sachet.ndma.gov.in",
    ],
    [
      24,
      "Odisha Agriculture",
      "Department notices and circulars|କୃଷି ବିଭାଗ ସୂଚନା|कृषि विभाग की सूचनाएँ",
      "agri.odisha.gov.in",
    ],
  ],
  market: [
    [
      27,
      "data.gov.in · AGMARKNET",
      "Daily commodity price reports|ଦୈନିକ ବଜାର ଦର|दैनिक मंडी भाव",
      ogd,
    ],
    [
      27,
      "AGMARKNET",
      "Mandi prices by commodity, market and date|ବଜାର ଓ ତାରିଖ ଅନୁସାରେ ଦର|मंडी और तारीख के अनुसार भाव",
      "agmarknet.gov.in",
    ],
    [
      0,
      "e-NAM",
      "National Agriculture Market · Check traded prices|ଜାତୀୟ କୃଷି ବଜାର · ଦର ଦେଖନ୍ତୁ|राष्ट्रीय कृषि बाज़ार · भाव देखें",
      "www.enam.gov.in/web/",
    ],
  ],
  help: [
    [
      24,
      "OUAT",
      "Odisha University of Agriculture and Technology · Extension support|କୃଷି ସମ୍ପ୍ରସାରଣ ସହାୟତା|कृषि विस्तार सहायता",
      "ouat.ac.in",
    ],
    [
      25,
      "Krishi Vigyan Kendra",
      "Find your district KVK for local expertise.|ଜିଲ୍ଲା କୃଷି ବିଜ୍ଞାନ କେନ୍ଦ୍ର ଖୋଜନ୍ତୁ।|जिले का कृषि विज्ञान केंद्र खोजें।",
      "kvk.icar.gov.in",
    ],
  ],
};
export function Directory({
  page,
  q,
  t,
  action,
}: {
  page: string;
  q: string;
  t: T;
  action: (crop: string) => void;
}) {
  const [saved, mark] = useState<string[]>(() => readList<string>("bookmarks"));
  const [only, toggle] = useState(false);
  const items: typeof schemes =
    page === "article"
      ? crops.map(([n, title, , info]) => [n, title, info, ""])
      : sources[page] || [];
  const visible = items.filter(
    ([, title, desc, url], i) =>
      (!only || saved.includes(title)) &&
      matches(
        q,
        title,
        desc,
        url,
        page === "article" ? crops[i][2] : "",
        labels[page],
      ),
  );
  return (
    <>
      {page === "scheme" && <p>{t("verify")}</p>}
      <div className="line">
        <h2>{t(page === "article" ? "guides" : "portals")}</h2>
        <button
          aria-pressed={only}
          className={only ? "active" : ""}
          onClick={() => toggle(!only)}
        >
          <Bookmark size={18} />
          {t(only ? "all" : "saved")}
        </button>
      </div>
      <div className="cards gallery">
        {visible.map(([id, title, desc, url]) => {
          const has = saved.includes(title);
          return (
            <article key={title}>
              <Picture index={id} alt={t(title)} />
              <div className="line">
                <h3>{t(title)}</h3>
                <button
                  aria-label={t("saved") + " · " + t(title)}
                  aria-pressed={has}
                  onClick={() => {
                    const next = has
                      ? saved.filter((s) => s !== title)
                      : [...saved, title];
                    if (!setPref("bookmarks", JSON.stringify(next)))
                      return alert(t("storageBlocked"));
                    mark(next);
                  }}
                >
                  <Bookmark fill={has ? "currentColor" : "none"} size={19} />
                </button>
              </div>
              <p>{t(desc)}</p>
              <Google
                query={
                  t(title) +
                  " " +
                  (page === "article"
                    ? "crop cultivation guide OUAT"
                    : "official agriculture") +
                  " Odisha"
                }
                t={t}
              />
              {url ? (
                <a
                  className="out"
                  target="_blank"
                  rel="noreferrer"
                  href={"https://" + url}
                >
                  {url.split("/")[0]} <ExternalLink size={15} />
                </a>
              ) : (
                <button onClick={() => action(t(title))}>{t("scan")}</button>
              )}
            </article>
          );
        })}
      </div>
      {!visible.length && <p>{t(only ? "noSaved" : "noMatch")}</p>}
    </>
  );
}
