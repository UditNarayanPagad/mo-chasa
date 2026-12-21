import { DailyMarket } from "./daily-market";
import { FieldDiary, assessment, ScanReport } from "./fieldwork";
import { uploadProduct } from "./product-photo";
import { Google } from "./search";
import { guide } from "./supplies.mjs";
import { Admin } from "./admin";
import { Planner } from "./planner";
import { exportCsv } from "./reports";
import {
  CalendarDays,
  ChevronRight,
  ChevronDown,
  Languages,
  Plus,
  Download,
  Search,
  ArrowLeft,
  Sunrise,
  Sun,
  Moon,
} from "lucide-react";
import { reportsFromFile } from "./mandi.mjs";
import { readList, getPref, setPref } from "./storage";
import { snapshot } from "./local";
import {
  ApiError,
  AuthForm,
  Security,
  signIn,
  tabSession,
  api,
  problem,
} from "./session";
import { Market } from "./market";
import { WeatherPanel } from "./weather";
import {
  Picture,
  Directory,
  crops,
  products,
  sources,
  photoFor,
  productName,
  cropFor,
  matches,
} from "./resources";
import { Catalogue, Reader, FarmCard, balance } from "./tools";
import { device } from "./local";
import React, { useState as state, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Sprout,
  House,
  Tractor,
  ScanLine,
  Store,
  Grid2X2,
  CloudSun,
  Calculator,
  ChartNoAxesCombined,
  Wallet,
  BookOpen,
  Landmark,
  Headphones,
  Bell,
  UserRound,
  ArrowRight,
  ClipboardList,
  Wheat,
  Leaf,
  Settings,
} from "lucide-react";
import { labels } from "./labels";
import { calculate, formulas } from "./math.mjs";
import "./style.css";
import "./dashboard.css";
type Row = Record<string, string | number>;
type Data = {
  rows: Row[];
  movements?: Row[];
  user?: { email: string; role: string };
  demo?: boolean;
  cloud?: boolean;
  shopConfigured?: boolean;
};
const icons: Record<string, typeof House> = {
  faq: Headphones,
  activity: BookOpen,
  home: House,
  farm: Sprout,
  scan: ScanLine,
  shop: Store,
  more: Grid2X2,
  weather: CloudSun,
  calc: Calculator,
  market: ChartNoAxesCombined,
  expense: Wallet,
  machine: Tractor,
  article: BookOpen,
  scheme: Landmark,
  help: Headphones,
  alert: Bell,
  account: UserRound,
  task: ClipboardList,
  fert: Leaf,
  seed: Wheat,
  admin: Settings,
  requests: ClipboardList,
  assessment: ScanLine,
};
const nav = ["home", "farm", "scan", "shop", "more"],
  tools = ["weather", "calc", "machine", "market", "expense", "help"],
  extra = [
    "faq",
    "activity",
    "task",
    "assessment",
    "article",
    "scheme",
    "alert",
    "requests",
  ];
const fields: Record<string, string> = {
  farm: "name crop area date location variety soilType waterSource target budget notes",
  activity:
    "fieldId crop variety event name date growth material quantity measure conditions labour notes",
  task: "fieldId name date status",
  expense: "fieldId type amount date name",
  brand: "name phone whatsapp address hours logo",
  product: "category name pack price stock reorder image description",
  weather: "location date name rain source",
  market: "location date name price source",
  article: "name notes date source",
  scheme: "name notes date source",
  alert: "name notes date source",
  help: "notes",
  booking: "date notes",
  enquiry: "notes",
  reservation: "quantity notes",
  scan: "fieldId crop age part color last spots bugs wilt recent wet wide",
};
const choices: Record<string, string[]> = {
  measure: ["kg", "L", "mm", "bags", "hoursWorked"],
  event: [
    "stage",
    "irrigation",
    "fert",
    "soil",
    "pests",
    "harvest",
    "sowing",
    "transplant",
    "weeding",
    "spray",
  ],
  status: ["planned", "done"],
  category: ["seed", "fert", "equipment", "partSale", "machine", "other"],
  type: ["cost", "income"],
};
const optional = [
  "growth",
  "material",
  "conditions",
  "labour",
  "budget",
  "description",
  "reorder",
  "fieldId",
  "quantity",
  "measure",
  "variety",
  "waterSource",
  "soilType",
  "target",
  "pack",
  "image",
];
const numeric =
    "labour reorder budget area amount price stock rain age fieldId quantity image".split(
      " ",
    ),
  checks = "spots bugs wilt recent wet wide".split(" ");
const requestKinds = ["reservation", "booking", "enquiry", "help"];
// Supabase's default confirmation email returns to the Site URL. Discard the
// fragment before navigation and sign in using the HttpOnly session endpoint.
const confirmation = (() => {
  const params = new URLSearchParams(location.hash.slice(1));
  if (!params.has("access_token") && !params.has("error_code")) return "";
  history.replaceState(null, "", location.pathname + location.search);
  return params.has("error_code") ? "confirmationFailed" : "confirmed";
})();
function App() {
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Kolkata",
  });
  const version = React.useRef(0);
  const inFlight = React.useRef(false);
  const [local, Local] = state(false),
    [records, Records] = state<Row[]>([]);
  const privateKinds = ["farm", "task", "expense", "assessment", "activity"];
  async function toggle() {
    try {
      Records(await device("state"));
      setPlot("");
      setFilter("");
      Q("");
      Local(!local);
      S("");
      M("");
    } catch {
      M("error");
    }
  }
  const [filter, setFilter] = state(""),
    [plot, setPlot] = state(""),
    [location, locate] = state(""),
    [pending, resume] = state("");
  const [lang, L] = state(
      [0, 1, 2].includes(Number(getPref("lang") ?? 1))
        ? Number(getPref("lang") ?? 1)
        : 1,
    ),
    [first, F] = state(!getPref("lang")),
    [page, P] = state(
      /^\/admin\/?$/.test(window.location.pathname) ? "admin" : "home",
    ),
    [adminTab, selectAdmin] = state("overview"),
    [month, filterMonth] = state(""),
    [data, D] = state<Data>({ rows: [] }),
    [form, S] = state(confirmation ? "login" : ""),
    [row, R] = state<Row>({}),
    [msg, M] = state<string>(confirmation),
    [busy, B] = state(false),
    [offline, O] = state(false),
    [unavailable, serviceDown] = state(false),
    [q, Q] = state(""),
    [chosenProduct, pickProduct] = state<number>(),
    [cat, C] = state("all"),
    [idx, I] = state(0),
    [result, A] = state(""),
    [photo, H] = state(""),
    [report, T] = state<Row>({});
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );
  const authPage = ["login", "register", "recover", "sms"].includes(form);
  const t = (k: string) => {
    const value = Object.hasOwn(labels, k) ? labels[k] : k;
    return value.split("|")[lang] || value.split("|")[0];
  };
  const locale = ["en-IN", "or-IN", "hi-IN"][lang];
  const list = (k: string) =>
      (local && privateKinds.includes(k) ? records : data.rows).filter(
        (r) => r.kind === k,
      ),
    brand = list("brand")[0] || {},
    admin = data.user?.role === "admin",
    operator = admin || data.user?.role === "staff";
  async function refresh() {
    const rev = ++version.current;
    try {
      const result = await api("state");
      if (rev !== version.current) return;
      D(result);
      serviceDown(false);
      O(false);
    } catch (e) {
      if (rev !== version.current) return;
      if (e instanceof ApiError && e.status === 401) {
        D({ rows: [] });
        M("expired");
        return;
      }
      serviceDown(e instanceof ApiError && e.status === 503);
      O(true);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    const update = () => {
      if (!document.hidden && navigator.onLine) refresh();
    };
    const interval = setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("focus", update);
      clearInterval(interval);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = ["en", "or", "hi"][lang];
  }, [lang]);
  useEffect(() => {
    const back = () =>
      go(
        window.location.pathname.startsWith("/admin")
          ? "admin"
          : history.state?.moPage || "home",
        undefined,
        true,
      );
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  function go(k: string, field?: Row, back = false) {
    if (!back && k !== page)
      history.pushState({ moPage: k }, "", k === "admin" ? "/admin" : "/");
    pickProduct(undefined);
    if (k === "admin") selectAdmin("overview");
    filterMonth("");
    locate(k === "weather" && field ? String(field.location) : "");
    setPlot(field && k !== "weather" ? String(field.id) : "");
    setFilter("");
    resume("");
    P(k);
    S("");
    M("");
    Q("");
    C(
      ["machine", "seed", "fert", "other", "equipment", "partSale"].includes(k)
        ? k
        : "all",
    );
    A("");
    T({});
    H("");
    scrollTo(0, 0);
  }
  function open(k: string, r: Row = {}) {
    const login =
      !(local && privateKinds.includes(k)) &&
      !data.user &&
      !["register", "login", "scan"].includes(k);
    resume(login ? k : "");
    S(login ? "login" : k);
    if (k === "activity" || k === "scan") {
      const farms = list("farm");
      const f = r.fieldId
        ? farms.find((x) => x.id === r.fieldId)
        : !r.id && farms.length === 1
          ? farms[0]
          : undefined;
      const linked = f && (!!r.fieldId || !r.crop || r.crop === f.crop);
      const elapsed = f
        ? Math.floor(
            (Date.parse(today) - Date.parse(String(f.date))) / 86400000,
          )
        : -1;
      R({
        ...r,
        fieldId: linked ? f.id : r.fieldId || "",
        crop: r.crop || (linked ? f.crop : ""),
        variety: r.variety || (linked ? f.variety : ""),
        age: linked && elapsed >= 0 ? elapsed : "",
      });
    } else R(r);
    M("");
    scrollTo(0, 0);
  }
  async function send(path: string, d: object, file?: File) {
    if (inFlight.current) return;
    inFlight.current = true;
    B(true);
    M("");
    try {
      if (
        local &&
        ((path === "save" && privateKinds.includes(String((d as Row).kind))) ||
          (path === "remove" && privateKinds.includes(String((d as Row).kind))))
      ) {
        Records(await device(path, d as Row));
        if (form) {
          filterMonth("");
          Q("");
          setFilter("");
          if (plot && Number(plot) !== (d as Row).fieldId) setPlot("");
          scrollTo(0, 0);
        }
        M("recorded");
        S("");
        T({});
        return;
      }
      if (path === "auth") {
        version.current++;
        const current = await signIn(d);
        version.current++;
        D(current);
        O(false);
        Local(false);
        setPlot("");
        Q("");
        setFilter("");
        S(pending);
        resume("");
        M(page === "admin" ? "" : "signedIn");
        scrollTo(0, 0);
        return;
      }
      if (path === "save" && file)
        d = { ...d, photo: await uploadProduct(file) };
      const response = await api(path, d);
      if (path === "import") M(response.added ? "recorded" : "alreadyCopied");
      if (path === "transfer") M(response.added ? "copied" : "alreadyCopied");
      if (path === "decision") M("updated");

      if (path === "resend") {
        M(form === "sms" ? "smsHint" : "confirmationSent");
        return;
      }
      if (path === "recover") {
        version.current++;
        D({ rows: [] });
        S("login");
        M("changed");
        await refresh();
        return;
      }
      if (path === "save" && form) {
        filterMonth("");
        Q("");
        setFilter("");
        if (plot && Number(plot) !== (d as Row).fieldId) setPlot("");
        scrollTo(0, 0);
      }
      S("");
      if (path === "decision" || path === "import") scrollTo(0, 0);
      if (path === "save")
        M(requestKinds.includes(String((d as Row).kind)) ? "sent" : "recorded");
      T({});
      if (path === "logout") {
        version.current++;
        D({ rows: [] });
        Local(false);
        Records([]);
        go("home");
      }
      await refresh();
    } catch (e) {
      const reason = problem(e, path);
      if (reason === "verifyMobile") {
        S("sms");
        M("");
        return;
      }
      if (reason === "confirmAccount") S("login");
      if (reason === "conflict") await refresh();
      if (reason === "expired") {
        D({ rows: [] });
        resume(form);
        S("login");
      }
      M(reason);
      if (!authPage) scrollTo(0, 0);
    } finally {
      inFlight.current = false;
      B(false);
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d: Row = {};
    const fd = new FormData(e.currentTarget);
    const file = fd.get("productPhoto");
    if (form === "product" && row.photo && !fd.has("clearPhoto"))
      d.photo = row.photo;
    fd.delete("productPhoto");
    fd.delete("clearPhoto");
    for (const [key, v] of fd)
      if (String(v).trim())
        d[key] = numeric.includes(key) ? Number(v) : String(v).trim();
    if (form === "farm" && d.target && d.target < d.date) {
      scrollTo(0, 0);
      return M("invalidDate");
    }
    if (!d.quantity && d.quantity !== 0) delete d.measure;
    if (form === "activity" && d.quantity !== undefined && !d.measure)
      return M("error");
    if (form === "scan") {
      H("");
      if (page !== "scan") go("scan");
      T(assessment(d, t, today));
      scrollTo(0, 0);
      S("");
      return;
    }
    send(
      "save",
      {
        kind: form,
        id: row.id,
        product: row.product,
        revision: row.revision,
        ...d,
      },
      file instanceof File && file.size ? file : undefined,
    );
  }
  const button = (k: string, action: () => void, cls = "") => (
    <button key={k} className={cls} onClick={action} disabled={busy}>
      {t(k)}
    </button>
  );
  function link(k: string) {
    const Icon = icons[k];
    return (
      <button
        key={k}
        className={page === k ? "active" : ""}
        aria-current={page === k ? "page" : undefined}
        onClick={() => go(k)}
      >
        <Icon />
        {t(k)}
      </button>
    );
  }
  const grid = (ks: string[]) => <div className="grid">{ks.map(link)}</div>;
  const search = (
    <input
      type="search"
      aria-label={t("search")}
      placeholder={t("search")}
      value={q}
      onChange={(e) => Q(e.target.value)}
    />
  );
  const fieldName = (id: string | number) =>
    list("farm").find((r) => r.id === id)?.name || "";
  const filterRows = (rows: Row[]) =>
    rows.filter((r) =>
      matches(
        q,
        Object.values(r),
        labels[r.event],
        labels[r.status || "pending"],
        labels[r.kind],
        fieldName(r.fieldId),
        list("farm").find((f) => f.id === r.fieldId)?.crop,
      ),
    );
  const needed = list("task").filter(
    (r) => r.status === "planned" && r.date <= today,
  );
  const attention = data.rows.filter(
    (r) =>
      requestKinds.includes(String(r.kind)) &&
      (operator
        ? !r.status
        : r.status === "accepted" &&
          ["booking", "reservation"].includes(String(r.kind))),
  );
  const favouriteIds = readList<number>("shop.saved");
  const favourites = list("product").filter(
    (p) => favouriteIds.includes(Number(p.id)) && Number(p.stock) > 0,
  );
  const low = admin
    ? list("product").filter((p) => Number(p.stock) <= Number(p.reorder ?? 5))
    : [];
  const alerts = needed.length + attention.length + low.length;
  function productResults(items: Row[]) {
    return items.map((p) => (
      <button
        key={p.id}
        className="jumpRow"
        onClick={() => {
          go("shop");
          pickProduct(Number(p.id));
          Q(t(productName(p)));
        }}
      >
        <Picture index={photoFor(p)} alt="" />
        {t(productName(p))}
        <strong>
          {p.stock !== undefined ? t("stock") + " · " + p.stock : t("askPrice")}
        </strong>
        <ChevronRight size={17} />
      </button>
    ));
  }
  const fieldOptions = list("farm").map((f) => (
    <option key={f.id} value={f.id}>
      {f.name} · {f.crop}
    </option>
  ));
  function removeField(r: Row) {
    if (privateKinds.some((k) => list(k).some((item) => item.fieldId === r.id)))
      return M("linked");
    if (confirm(t("remove") + "?")) send("remove", { id: r.id, kind: "farm" });
  }
  const openRecord = (k: string, r: Row = {}) =>
    open(k, { ...(plot ? { fieldId: Number(plot) } : {}), ...r });
  const listing = (k: string) => {
    const rows = filterRows(list(k)).sort((a, b) =>
      String(b.date).localeCompare(String(a.date)),
    );
    return list(k).length ? (
      <section>
        <h2>{t("posted")}</h2>
        {rows.length ? cards(k, rows) : <p>{t("noMatch")}</p>}
      </section>
    ) : null;
  };
  function cards(k: string, rows = list(k), manage = false) {
    return rows.length ? (
      <div className={k === "farm" ? "cards plots" : "cards"}>
        {rows.map((r) => {
          if (k === "farm")
            return (
              <FarmCard
                key={r.id}
                row={r}
                t={t}
                list={list}
                open={open}
                show={(view) => go(view, r)}
                remove={() => removeField(r)}
                today={today}
              />
            );
          const request = requestKinds.includes(k);
          const Icon = icons[String(r.category)] || icons[k] || Leaf;
          return (
            <article key={r.id}>
              {[
                "activity",
                "assessment",
                "product",
                "market",
                "article",
                "scheme",
              ].includes(k) ? (
                <Picture
                  index={
                    k === "activity"
                      ? ((
                          {
                            irrigation: 30,
                            stage: 24,
                            soil: 26,
                            harvest: 0,
                            fert: 12,
                            pests: 4,
                          } as Record<string, number>
                        )[r.event] ?? 25)
                      : photoFor(r)
                  }
                  alt={String(r.name)}
                />
              ) : (
                <Icon />
              )}
              <h3>{r.name || t(k)}</h3>
              {k === "product" && (
                <strong>
                  {r.availability === "ask" ? (
                    t("askPrice")
                  ) : (
                    <>
                      ₹{r.price} /{" "}
                      {r.category === "machine"
                        ? t("day")
                        : r.pack || t("unit")}
                    </>
                  )}
                </strong>
              )}
              {Object.entries(r)
                .filter(
                  ([key]) =>
                    ![
                      "kind",
                      "image",
                      "photo",
                      "imageUrl",
                      "id",
                      "name",
                      "created",
                      "availability",
                      "revision",
                      "reservable",
                      "expires",
                      "product",
                      ...(request ? ["status"] : []),
                      "logo",
                      "owner",
                      ...(k === "product" ? ["price"] : []),
                    ].includes(key),
                )
                .map(([key, value]) => (
                  <div key={key}>
                    {t(key)} ·{" "}
                    {key === "fieldId"
                      ? fieldName(value)
                      : choices[key]
                        ? t(String(value))
                        : value}
                  </div>
                ))}
              {k === "assessment" && (
                <Google
                  t={t}
                  query={[
                    r.name,
                    r.part,
                    r.color,
                    r.symptoms,
                    "crop symptoms Odisha OUAT ICAR",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              )}
              {k === "task" && (
                <>
                  {r.status === "planned" && r.date < today && (
                    <small>{t("overdue")}</small>
                  )}
                  {button(
                    r.status === "planned" ? "finish" : "again",
                    () =>
                      send("save", {
                        ...r,
                        status: r.status === "planned" ? "done" : "planned",
                      }),
                    "solid",
                  )}
                </>
              )}
              {k === "product" &&
                !manage &&
                Number(r.stock) > 0 &&
                button(
                  r.category === "machine" ? "booking" : "enquiry",
                  () =>
                    open(r.category === "machine" ? "booking" : "enquiry", {
                      product: r.id,
                    }),
                  "solid",
                )}
              {request && (
                <>
                  <small>
                    #{r.id} · {r.created} UTC
                  </small>
                  <p>
                    {r.owner} · {t(String(r.status || "pending"))}
                  </p>
                  {r.expires && (
                    <p>
                      {t("expires")} ·{" "}
                      {new Date(Number(r.expires)).toLocaleString(
                        ["en-IN", "or-IN", "hi-IN"][lang],
                        { timeZone: "Asia/Kolkata" },
                      )}{" "}
                      IST
                    </p>
                  )}
                  {operator &&
                    !r.status &&
                    (["help", "enquiry"].includes(k) ? (
                      <form
                        className="reply"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const d = new FormData(e.currentTarget);
                          send("decision", {
                            id: r.id,
                            status: "accepted",
                            reply: d.get("reply"),
                          });
                        }}
                      >
                        <label>
                          {t("reply")}
                          <textarea required maxLength={500} name="reply" />
                        </label>
                        <button disabled={busy} className="solid">
                          {t("respond")}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            send("decision", { id: r.id, status: "declined" })
                          }
                        >
                          {t("declined")}
                        </button>
                      </form>
                    ) : (
                      ["accepted", "declined"].map((status) =>
                        button(status, () =>
                          send("decision", { id: r.id, status }),
                        ),
                      )
                    ))}
                  {(!r.status ||
                    (r.status === "accepted" &&
                      ["booking", "reservation"].includes(k))) &&
                    button(
                      "cancelRequest",
                      () =>
                        confirm(t("cancelRequest") + "?") &&
                        send("decision", { id: r.id, status: "cancelled" }),
                    )}
                  {operator &&
                    r.status === "accepted" &&
                    ["booking", "reservation"].includes(k) &&
                    button(
                      "fulfilled",
                      () =>
                        confirm(t("fulfilled") + "?") &&
                        send("decision", { id: r.id, status: "fulfilled" }),
                    )}
                </>
              )}
              {(manage || privateKinds.includes(k)) && (
                <>
                  {k !== "assessment" && button("edit", () => open(k, r))}
                  {button(
                    "remove",
                    () =>
                      confirm(t("remove") + "?") &&
                      send("remove", { id: r.id, kind: k }),
                  )}
                </>
              )}
            </article>
          );
        })}
      </div>
    ) : (
      <p>{t("empty")}</p>
    );
  }
  async function copyDevice() {
    try {
      const { deviceId, rows } = await snapshot();
      if (!rows.length) {
        M("noLocal");
        return;
      }
      if (
        confirm(
          t("copyWarning") + " " + rows.length + " → " + data.user?.email + "?",
        )
      )
        await send("transfer", { deviceId, rows });
    } catch {
      M("storageBlocked");
    }
  }
  const auth = (
    <>
      {button("login", () => open("login"), "solid")}
      {button("register", () => open("register"))}
      {!local &&
        page !== "requests" &&
        page !== "admin" &&
        button("local", toggle)}
    </>
  );
  const optionalField = (k: string) =>
    (optional.includes(k) && form !== "reservation") ||
    (["farm", "booking", "reservation"].includes(form) && k === "notes");
  const editor = (
    <form key={form} onSubmit={submit}>
      <h2>{t(form === "scan" ? "guided" : form)}</h2>
      {["booking", "enquiry", "reservation"].includes(form) && (
        <>
          <h3>{row.name}</h3>
          <p>{t("requestNotice")}</p>
        </>
      )}
      {requestKinds.includes(form) && data.shopConfigured === false && (
        <p role="alert">{t("unattended")}</p>
      )}
      {form === "reservation" && (
        <p>
          ₹{row.price} / {row.pack || t("unit")} · {t("stock")} {row.stock} ·{" "}
          {t("holdPolicy")}
        </p>
      )}
      {form === "product" && data.cloud && admin && (
        <>
          <label>
            {t("publicProductPhoto")}
            <input
              type="file"
              name="productPhoto"
              accept="image/jpeg,image/png,image/webp"
            />
            <small>{t("photoLimit")}</small>
          </label>
          {row.photo && (
            <label>
              <input type="checkbox" name="clearPhoto" />
              {t("clearPhoto")}
            </label>
          )}
        </>
      )}
      {form === "product" && (
        <label>
          <input
            name="reservable"
            type="checkbox"
            defaultChecked={row.reservable === "on"}
          />
          {t("enableHolds")}
        </label>
      )}
      {["farm", "scan", "activity"].includes(form) && (
        <datalist id="crops">
          {crops.map(([n, name]) => (
            <option key={n} value={t(name)} />
          ))}
        </datalist>
      )}
      {form === "scan" && (
        <>
          <label>
            <small>{t("scanPrivacy")}</small>
            {t("photo")}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  if (
                    f.size > 8 * 1024 * 1024 ||
                    !["image/jpeg", "image/png", "image/webp"].includes(f.type)
                  ) {
                    e.currentTarget.value = "";
                    H("");
                    M("badPhoto");
                    return;
                  }
                  M("");
                  H(URL.createObjectURL(f));
                }
              }}
            />
          </label>
          {photo && (
            <img
              onError={() => {
                H("");
                M("badPhoto");
              }}
              width="180"
              src={photo}
              alt={t("photo")}
            />
          )}
        </>
      )}
      {fields[form]?.split(" ").map((k) =>
        k === "fieldId" ? (
          !fieldOptions.length ? null : (
            <label key={k}>
              {t(k)}
              <select
                name={k}
                onChange={(e) => {
                  if (!["scan", "activity"].includes(form)) return;
                  const id = Number(e.currentTarget.value),
                    f = list("farm").find((x) => x.id === id);
                  const days = f
                    ? Math.floor(
                        (Date.parse(today) - Date.parse(String(f.date))) /
                          86400000,
                      )
                    : -1;
                  R({
                    ...row,
                    fieldId: id || "",
                    crop: f?.crop || "",
                    variety: f?.variety || "",
                    age: days >= 0 ? days : "",
                  });
                }}
                defaultValue={
                  row.fieldId ??
                  (!row.id && fieldOptions.length === 1
                    ? list("farm")[0].id
                    : "")
                }
              >
                <option value="">{t("unlink")}</option>
                {fieldOptions}
              </select>
            </label>
          )
        ) : k === "image" ? (
          <label key={k}>
            {t(k)}
            <select name="image" defaultValue={row.image ?? ""}>
              <option value="">{t("auto")}</option>
              {[...products, ...crops].map(([id, title]) => (
                <option key={id} value={id}>
                  {t(String(title))}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label key={k}>
            {t(k === "date" && form === "farm" ? "sown" : k)}{" "}
            {optionalField(k) ? <small>({t("optional")})</small> : null}
            {choices[k] ? (
              <select name={k} defaultValue={row[k]}>
                {choices[k].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                key={
                  ["crop", "variety", "age"].includes(k) ? k + row.fieldId : k
                }
                list={k === "crop" ? "crops" : undefined}
                name={k}
                defaultValue={
                  row[k] ??
                  (k === "date"
                    ? today
                    : k === "logo"
                      ? "/icon.png"
                      : undefined)
                }
                type={
                  checks.includes(k)
                    ? "checkbox"
                    : numeric.includes(k)
                      ? "number"
                      : k === "target"
                        ? "date"
                        : ["email", "password", "date"].includes(k)
                          ? k
                          : "text"
                }
                max={
                  form === "reservation" && k === "quantity"
                    ? row.stock
                    : undefined
                }
                min={
                  form === "reservation" && k === "quantity"
                    ? 1
                    : k === "date" && form === "booking"
                      ? today
                      : k === "budget"
                        ? 0.01
                        : k === "area"
                          ? 0.00001
                          : numeric.includes(k)
                            ? 0
                            : undefined
                }
                step={
                  ["stock", "reorder"].includes(k) ||
                  (form === "reservation" && k === "quantity")
                    ? 1
                    : ["budget", "price", "amount"].includes(k)
                      ? 0.01
                      : "any"
                }
                required={!checks.includes(k) && !optionalField(k)}
                minLength={1}
                maxLength={500}
              />
            )}
          </label>
        ),
      )}
      <button className="solid" disabled={busy}>
        {t(form === "scan" ? "check" : "save")}
      </button>
      <button
        type="button"
        onClick={() => {
          H("");
          S("");
          M("");
          resume("");
        }}
      >
        {t("cancel")}
      </button>
    </form>
  );
  const hour = new Date(Date.now() + 19800000).getUTCHours();
  const GreetingIcon =
    hour < 6 || hour >= 18 ? Moon : hour < 12 ? Sunrise : Sun;
  const planner = (
    <Planner
      t={t}
      locale={locale}
      today={today}
      tasks={list("task")}
      fields={list("farm")}
      busy={busy}
      add={(date) => open("task", { date })}
      change={(r) =>
        send("save", { ...r, status: r.status === "done" ? "planned" : "done" })
      }
    />
  );

  function faqContent() {
    const answers = [1, 2, 3, 4].filter((i) =>
      matches(
        q,
        labels["qa" + i],
        labels["ans" + i],
        labels[["scan", "fert", "irrigation", "machine"][i - 1]],
      ),
    );
    const guides = crops.filter(([, name, aliases, info]) =>
      matches(q, name, aliases, info),
    );
    return (
      <>
        {answers.map((i) => (
          <details key={i}>
            <summary>{t("qa" + i)}</summary>
            {t("ans" + i)}
          </details>
        ))}
        {guides.map(([id, name, , info]) => (
          <details key={name}>
            <summary>
              {t(name)} · {t("farmCheck")}
            </summary>
            <Picture index={id} alt={t(name)} />
            {t(info)}
          </details>
        ))}
        {!answers.length && !guides.length && <p>{t("noMatch")}</p>}
      </>
    );
  }
  function farmView() {
    const diary = page === "activity",
      task = page === "task",
      expense = page === "expense";
    const options = diary
      ? choices.event
      : task
        ? choices.status
        : expense
          ? choices.type
          : [];
    const fieldRecords = list(page).filter(
      (r) =>
        (!plot || String(r.fieldId) === plot) &&
        (!month || String(r.date).startsWith(month)),
    );
    const entries = filterRows(fieldRecords)
      .filter(
        (r) =>
          !filter ||
          r.event === filter ||
          r.status === filter ||
          r.type === filter,
      )
      .sort((a, b) =>
        task
          ? Number(a.status === "done") - Number(b.status === "done") ||
            String(a.date).localeCompare(String(b.date))
          : String(b.date || b.created).localeCompare(
              String(a.date || a.created),
            ),
      );
    const shortcuts = diary ? (
      <>
        <p>{t("diaryHelp")}</p>
        <FieldDiary
          farm={
            list("farm").find((f) => String(f.id) === plot) ||
            (!plot && list("farm").length === 1 ? list("farm")[0] : undefined)
          }
          list={list}
          t={t}
          today={today}
          select={setPlot}
          scan={() => openRecord("scan")}
          task={(r) => open("task", r)}
        />
        <div className="featured diary">
          {choices.event.map((e, i) => (
            <button
              key={e}
              onClick={() =>
                openRecord("activity", {
                  event: e,
                  name: t(e),
                  measure: [
                    "hoursWorked",
                    "L",
                    "kg",
                    "kg",
                    "hoursWorked",
                    "kg",
                    "kg",
                    "hoursWorked",
                    "hoursWorked",
                    "L",
                  ][i],
                })
              }
            >
              <Picture
                index={[24, 30, 12, 26, 4, 0, 8, 25, 23, 36][i]}
                alt=""
              />
              {t(e)}
            </button>
          ))}
        </div>
      </>
    ) : null;
    if (!local && !data.user)
      return (
        <>
          <article className="welcome">
            <Picture index={diary ? 25 : 24} alt="" />
            <div>
              <p>
                {t(
                  diary
                    ? "diaryHelp"
                    : task
                      ? "taskHelp"
                      : expense
                        ? "costHelp"
                        : page === "assessment"
                          ? "scanHelp"
                          : "farmHelp",
                )}
              </p>
              {auth}
            </div>
          </article>
          {diary && (
            <div className="filters">
              {choices.event.map((k) => (
                <button
                  key={k}
                  onClick={() =>
                    openRecord("activity", { event: k, name: t(k) })
                  }
                >
                  {t(k)}
                </button>
              ))}
            </div>
          )}
        </>
      );
    return (
      <>
        {page === "farm" && (
          <>
            {!list("farm").length && <p>{t("farmHelp")}</p>}
            {list("farm").length > 0 && (
              <div className="metrics totals">
                <div>
                  {list("farm").length} · {t("fieldId")}
                </div>
                <div>
                  {Number(
                    list("farm")
                      .reduce((s, r) => s + Number(r.area), 0)
                      .toFixed(4),
                  )}{" "}
                  {t("acres")}
                </div>
                <div>
                  {t("planned")} ·{" "}
                  {list("task").filter((r) => r.status === "planned").length}
                </div>
              </div>
            )}
          </>
        )}
        {expense && (
          <div className="metrics totals">
            {["income", "cost", "balance"].map((k) => (
              <div key={k}>
                {t(k)}
                <strong>
                  ₹
                  {(k === "balance"
                    ? balance(fieldRecords)
                    : Math.abs(
                        balance(fieldRecords.filter((r) => r.type === k)),
                      )
                  ).toFixed(2)}
                </strong>
              </div>
            ))}
          </div>
        )}
        {page === "assessment"
          ? button("scan", () => openRecord("scan"), "solid")
          : button("add", () => openRecord(page), "solid")}
        {shortcuts}
        {(diary || expense || task) && (
          <div className="filters">
            <input
              type="month"
              value={month}
              aria-label={t("month")}
              onChange={(e) => filterMonth(e.target.value)}
            />
            {month && button("allMonths", () => filterMonth(""))}
            <button
              disabled={!entries.length}
              onClick={() =>
                exportCsv("mo-chasa-" + page + "-" + today, [
                  [
                    "Date",
                    "Field",
                    "Name",
                    "Type",
                    "Details",
                    "Amount INR",
                    "Quantity",
                    "Unit",
                    ...(diary
                      ? [
                          "Crop",
                          "Variety",
                          "Stage",
                          "Input",
                          "Conditions",
                          "Labour hours",
                        ]
                      : []),
                  ],
                  ...entries.map((r) => [
                    r.date,
                    fieldName(r.fieldId),
                    r.name,
                    r.event || r.status || r.type,
                    r.notes,
                    r.amount,
                    r.quantity,
                    r.measure,
                    ...(diary
                      ? [
                          r.crop,
                          r.variety,
                          r.growth,
                          r.material,
                          r.conditions,
                          r.labour,
                        ]
                      : []),
                  ]),
                ])
              }
            >
              <Download size={18} /> CSV
            </button>
          </div>
        )}
        {page === "farm" && (
          <div className="filters">
            {["task", "activity", "expense", "assessment"].map(link)}
          </div>
        )}
        <div className="bar">
          {search}
          {page !== "farm" && fieldOptions.length > 0 && (
            <select
              aria-label={t("fieldId")}
              value={plot}
              onChange={(e) => setPlot(e.target.value)}
            >
              <option value="">
                {t("all")} · {t("fieldId")}
              </option>
              {fieldOptions}
            </select>
          )}
          {options.length > 0 && (
            <select
              aria-label={t("type")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">{t("all")}</option>
              {options.map((opt) => (
                <option key={opt} value={opt}>
                  {t(opt)}
                </option>
              ))}
            </select>
          )}
        </div>
        {entries.length ? (
          cards(page, entries)
        ) : (
          <p role="status">{t(q || filter ? "noMatch" : "empty")}</p>
        )}
        {page === "farm" && planner}
        {page !== "farm" && link("farm")}
      </>
    );
  }

  function content() {
    if (authPage)
      return (
        <AuthForm
          mode={form}
          busy={busy}
          t={t}
          error={msg === "changed" ? "" : msg}
          change={(mode) => {
            M("");
            S(mode);
          }}
          submit={send}
          cancel={() => {
            S("");
            resume("");
            M("");
          }}
          useDevice={
            privateKinds.includes(pending)
              ? async () => {
                  await toggle();
                  S(pending);
                  resume("");
                }
              : undefined
          }
        />
      );
    if (form) return editor;
    switch (page) {
      case "home":
        return (
          <>
            <div className="spotlight">
              <section className="hero">
                <span className="eyebrow">
                  <Leaf size={16} />
                  {t("guidedTag")}
                </span>
                <h1>{t("healthCheck")}</h1>
                <p>{t("scanIntro")}</p>
                <button
                  onClick={() => {
                    go("scan");
                    open("scan");
                  }}
                >
                  <ScanLine size={22} />
                  {t("scan")} <ArrowRight size={19} />
                </button>
              </section>
              <WeatherPanel mini expand={() => go("weather")} t={t} />
            </div>
            <div className="sectionTitle">
              <h2>{t("quick")}</h2>
              <button onClick={() => go("more")}>
                {t("viewAll")}
                <ArrowRight size={18} />
              </button>
            </div>
            {grid(tools)}
            {(data.user || local) && (
              <div className="homeFarm">
                {planner}
                <article className="fieldPeek">
                  <div className="sectionTitle">
                    <h2>{t("farm")}</h2>
                    <button onClick={() => open("farm")}>
                      <Plus size={18} />
                      {t("addField")}
                    </button>
                  </div>
                  {list("farm")
                    .slice(0, 3)
                    .map((f) => (
                      <button
                        className="jumpRow"
                        key={f.id}
                        onClick={() => go("activity", f)}
                      >
                        <Picture index={photoFor(f)} alt="" />
                        <div>
                          {f.name}
                          <small>
                            {f.crop} · {f.area} {t("acres")}
                          </small>
                        </div>
                        <ChevronRight size={20} />
                      </button>
                    ))}
                  {!list("farm").length && <p>{t("setFarmBody")}</p>}
                  <button onClick={() => go("farm")}>
                    {t("viewAll")}
                    <ArrowRight size={18} />
                  </button>
                </article>
              </div>
            )}
            <div className="sectionTitle">
              <h2>{t("shopBy")}</h2>
              <button onClick={() => go("shop")}>
                {t("browse")}
                <ArrowRight size={18} />
              </button>
            </div>
            <div className="featured categoryShelf">
              {[
                "fert",
                "seed",
                "equipment",
                "partSale",
                "other",
                "machine",
              ].map((key, i) => (
                <button key={key} onClick={() => go(key)}>
                  <Picture index={[12, 8, 36, 38, 22, 14][i]} alt="" />
                  <span>
                    {t(key === "machine" ? "rentals" : key)}{" "}
                    <ArrowRight size={19} />
                  </span>
                </button>
              ))}
            </div>
            {!data.user && !local && (
              <article className="getStarted">
                <Picture index={24} alt="" />
                <div>
                  <h2>{t("setFarm")}</h2>
                  <p>{t("setFarmBody")}</p>
                </div>
                <button className="solid" onClick={() => open("farm")}>
                  <Plus size={18} />
                  {t("addField")}
                </button>
              </article>
            )}
            {["market", "alert"].map((k) =>
              list(k).length ? (
                <section key={k}>
                  <h2>{t(k)}</h2>
                  {cards(k, list(k).slice(0, 1))}
                </section>
              ) : null,
            )}
          </>
        );
      case "faq":
        return (
          <>
            <input
              type="search"
              placeholder={t("search")}
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
            {"webkitSpeechRecognition" in window &&
              button("listen", () => {
                if (!confirm(t("consent"))) return;
                const Speech = (
                  window as unknown as {
                    webkitSpeechRecognition: new () => {
                      start: () => void;
                      lang: string;
                      onresult: (e: {
                        results: { transcript: string }[][];
                      }) => void;
                      onerror: () => void;
                    };
                  }
                ).webkitSpeechRecognition;
                const speech = new Speech();
                speech.lang = document.documentElement.lang + "-IN";
                speech.onresult = (e) => Q(e.results[0][0].transcript);
                speech.onerror = () => M("error");
                speech.start();
              })}
            {q.trim() && (
              <Google t={t} query={q.trim() + " agriculture Odisha OUAT"} />
            )}
            {faqContent()}
          </>
        );
      case "more": {
        const found = q.trim()
          ? list("product").filter((p) =>
              matches(
                q,
                productName(p),
                labels[p.category],
                p.pack,
                p.description,
                guide(p).use,
                guide(p).crops,
                cropFor(String(p.name))?.slice(1, 3) || "",
              ),
            )
          : [];
        const keys = [
          ...tools,
          ...extra,
          "account",
          ...(admin ? ["admin"] : []),
        ].filter((k) =>
          matches(
            q,
            labels[k],
            k,
            sources[k] || [],
            k === "article" ? crops : [],
            k === "faq" ? [1, 2, 3, 4].map((i) => labels["qa" + i]) : [],
            k === "weather" ? labels.week : "",
            k === "activity" ? choices.event.map((e) => labels[e]) : [],
            list(k).map((r) => Object.values(r)),
          ),
        );
        return (
          <>
            {search}
            {q.trim() && (
              <Google query={q.trim() + " agriculture Odisha"} t={t} />
            )}
            {found.length > 0 && (
              <article className="productSearch">
                <h3>{t("shop")}</h3>
                {productResults(found)}
              </article>
            )}
            {keys.length ? (
              <div className="grid">
                {keys.map((k) => {
                  const Icon = icons[k];
                  return (
                    <button
                      key={k}
                      onClick={() => {
                        go(k);
                        if (
                          q &&
                          [
                            "scheme",
                            "article",
                            "alert",
                            "faq",
                            "market",
                            "help",
                            "activity",
                          ].includes(k) &&
                          !matches(q, labels[k], k)
                        )
                          Q(q);
                      }}
                    >
                      <Icon />
                      {t(k)}
                    </button>
                  );
                })}
              </div>
            ) : (
              !found.length && <p>{t("noMatch")}</p>
            )}
          </>
        );
      }
      case "account":
        return data.user ? (
          <>
            <article className="profile">
              <h2>{data.user.email}</h2>
              <p>{t(tabSession() ? "tabOnly" : "signedIn")}</p>
              {button("copyDevice", copyDevice)}
              <Security
                key={data.user.email}
                deletable={data.user.role === "farmer"}
                email={data.user.email}
                deleted={() => {
                  version.current++;
                  D({ rows: [] });
                  go("home");
                  M("deleted");
                  refresh();
                }}
                t={t}
                reset={() => {
                  version.current++;
                  D({ rows: [] });
                  S("login");
                  M("changed");
                  refresh();
                }}
              />
              <a
                className="out"
                download="mo-chasa-data.json"
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(
                    JSON.stringify(
                      data.rows.filter(
                        (r) =>
                          privateKinds.includes(String(r.kind)) ||
                          r.owner === data.user?.email,
                      ),
                    ),
                  )
                }
              >
                {t("download")}
              </a>
            </article>
            {admin && link("admin")}
            {link("requests")}
            {button("logout", () => send("logout", {}))}
          </>
        ) : (
          auth
        );
      case "activity":
      case "farm":
      case "expense":
      case "task":
      case "assessment":
        return farmView();
      case "shop":
      case "machine":
      case "seed":
      case "fert":
      case "equipment":
      case "partSale":
      case "other":
        return (
          <Catalogue
            rows={list("product")}
            brand={brand}
            open={open}
            t={t}
            cat={cat}
            chosenProduct={chosenProduct}
            setCat={(category) => {
              if (chosenProduct) {
                pickProduct(undefined);
                Q("");
              }
              C(category);
            }}
            q={q}
            onSearch={(text) => {
              pickProduct(undefined);
              Q(text);
            }}
          />
        );
      case "weather":
        return (
          <>
            <WeatherPanel t={t} place={location} />
            {listing("weather")}
          </>
        );
      case "scheme":
      case "article":
      case "market":
      case "alert":
      case "help":
        return (
          <>
            {page === "help" && button("message", () => open("help"), "solid")}
            {search}
            {page === "alert" &&
              !q &&
              (alerts > 0 || favourites.length > 0) && (
                <article className="attentionPanel">
                  <h2>{t("today")}</h2>
                  {needed.length > 0 && (
                    <button
                      className="jumpRow"
                      onClick={() => {
                        go("task");
                        setFilter("planned");
                      }}
                    >
                      {t("dueTasks")} · {needed.length}
                      <ArrowRight size={18} />
                    </button>
                  )}
                  {attention.length > 0 && (
                    <button
                      className="jumpRow"
                      onClick={() => {
                        go("requests");
                        setFilter(operator ? "pending" : "accepted");
                      }}
                    >
                      {t("requests")} · {t(operator ? "pending" : "accepted")} ·{" "}
                      {attention.length}
                      <ArrowRight size={18} />
                    </button>
                  )}
                  {low.length > 0 && (
                    <button
                      className="jumpRow"
                      onClick={() => {
                        go("admin");
                        selectAdmin("inventoryTab");
                      }}
                    >
                      {t("lowOrOut")} · {low.length}
                      <ArrowRight size={18} />
                    </button>
                  )}
                  {favourites.length > 0 && (
                    <>
                      <h3>
                        {t("favourites")} · {t("inStockLabel")}
                      </h3>
                      {productResults(favourites)}
                    </>
                  )}
                </article>
              )}
            {page === "market" && (
              <>
                <Market t={t} q={q} today={today} />
                {!list("market").length && <p>{t("noPrices")}</p>}
              </>
            )}
            <Google
              t={t}
              query={(q.trim() || t(page)) + " agriculture Odisha"}
            />
            {listing(page)}
            <Directory
              key={page}
              t={t}
              q={q}
              page={page}
              action={(crop) => {
                go("scan");
                open("scan", { crop });
              }}
            />
          </>
        );
      case "scan":
        return report.name ? (
          <article>
            <ScanReport row={report} t={t} />
            {(local || (data.user && !offline && navigator.onLine)) &&
              button("save", () =>
                send("save", { kind: "assessment", ...report }),
              )}
            {!local &&
              (!data.user || offline || !navigator.onLine) &&
              button("saveDevice", async () => {
                try {
                  const localCheck = { ...report };
                  delete localCheck.fieldId;
                  Records(
                    await device("save", { kind: "assessment", ...localCheck }),
                  );
                  Local(true);
                  T({});
                  M("recorded");
                } catch {
                  M("error");
                }
              })}
            {button("scan", () => open("scan"))}
          </article>
        ) : (
          <>
            <p>{t("guided")}</p>
            <div className="cropGrid">
              {crops.map(([i, name]) => (
                <button key={i} onClick={() => open("scan", { crop: t(name) })}>
                  <Picture index={i} alt="" />
                  {t(name)}
                </button>
              ))}
            </div>
            {button("scan", () => open("scan"), "solid")}
          </>
        );
      case "requests":
      case "admin": {
        if (!data.user)
          return (
            <article className="welcome">
              <div>
                {page === "admin" && <p>{t("ownerOnly")}</p>}
                {auth}
              </div>
            </article>
          );
        const inbox = (
          <>
            {search}
            <div className="filters">
              <select
                aria-label={t("status")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  "",
                  "pending",
                  "accepted",
                  "declined",
                  "fulfilled",
                  "cancelled",
                  "holdExpired",
                ].map((v) => (
                  <option key={v} value={v}>
                    {t(v || "all")}
                  </option>
                ))}
              </select>
              {button("refreshList", refresh)}
            </div>
            {requestKinds.map((k) => (
              <section key={k}>
                <h2>{t(k)}</h2>
                {cards(
                  k,
                  (q.match(/^#\d+$/)
                    ? list(k).filter((r) => "#" + r.id === q)
                    : filterRows(list(k))
                  ).filter(
                    (r) => !filter || (r.status || "pending") === filter,
                  ),
                )}
              </section>
            ))}
          </>
        );
        if (page === "requests") return inbox;
        if (!admin)
          return (
            <article>
              <p>{t("ownerOnly")}</p>
              {link("account")}
            </article>
          );
        return (
          <Admin
            tab={adminTab}
            select={(v, id) => {
              selectAdmin(v);
              M("");
              Q(id ? "#" + id : "");
              setFilter("");
            }}
            t={t}
            today={today}
            locale={locale}
            brand={brand}
            rows={data.rows}
            movements={data.movements || []}
            open={open}
            remove={(r) =>
              confirm(t("remove") + " · " + r.name + "?") &&
              send("remove", { id: r.id, kind: "product" })
            }
            reload={refresh}
            requests={inbox}
            posts={
              <>
                {[
                  "brand",
                  "alert",
                  "weather",
                  "market",
                  "article",
                  "scheme",
                ].map((k) => (
                  <details key={k}>
                    <summary>{t(k)}</summary>
                    {button("add", () => open(k))}
                    {k === "market" && (
                      <DailyMarket
                        t={t}
                        busy={busy}
                        publish={(reports) =>
                          send("import", { kind: k, reports })
                        }
                      />
                    )}
                    {["market", "weather"].includes(k) && (
                      <label>
                        {t("import")}
                        <input
                          type="file"
                          accept=".json"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              e.currentTarget.value = "";
                              if (file.size > 64000) throw Error();
                              const reports = reportsFromFile(
                                k,
                                JSON.parse(await file.text()),
                                today,
                              );
                              if (
                                !confirm(
                                  t("publish") + " " + reports.length + "?",
                                )
                              )
                                return;
                              await send("import", {
                                kind: k,
                                reports,
                              });
                            } catch {
                              M("error");
                            }
                          }}
                        />
                      </label>
                    )}
                    {cards(k, list(k), true)}
                  </details>
                ))}
              </>
            }
          />
        );
      }
      case "calc":
        return (
          <form
            key={idx}
            onSubmit={(e) => {
              e.preventDefault();
              const values = Array.from(
                e.currentTarget.querySelectorAll("input"),
              ).map((i) => i.valueAsNumber);
              A(String(calculate(idx, values) ?? t("error")));
            }}
          >
            <select
              aria-label={t("calc")}
              value={idx}
              onChange={(e) => {
                I(+e.target.value);
                A("");
              }}
            >
              {formulas.map(([name], i) => (
                <option value={i} key={i}>
                  {t(String(name))}
                </option>
              ))}
            </select>
            {String(formulas[idx][1])
              .split(",")
              .map((k) => (
                <label key={k}>
                  {t(k)}
                  <input
                    required
                    type={["date", "today"].includes(k) ? "date" : "number"}
                    defaultValue={k === "today" ? today : undefined}
                    min="0"
                    step="any"
                    onChange={() => A("")}
                  />
                </label>
              ))}
            <p>{String(formulas[idx][2])}</p>
            <button className="solid">{t("calc")}</button>
            <output>{result}</output>
          </form>
        );
      default:
        return null;
    }
  }
  return (
    <>
      <header>
        <div>
          <button className="wordmark" onClick={() => go("home")}>
            {brand.logo ? (
              <img width="38" src={String(brand.logo)} alt="" />
            ) : (
              <span className="emblem">
                <Sprout size={27} />
              </span>
            )}
            {brand.name || "Mo Chasa"}
          </button>
          <nav>{nav.map(link)}</nav>
          <div className="headerTools">
            <div className="language">
              <Languages size={18} />
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => {
                  setPref("lang", e.target.value);
                  L(+e.target.value);
                  F(false);
                }}
              >
                {["English", "ଓଡ଼ିଆ", "हिन्दी"].map((n, i) => (
                  <option key={i} value={i}>
                    {n}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </div>
            <button
              aria-label={t("search")}
              onClick={() => {
                go("more");
                requestAnimationFrame(() =>
                  document
                    .querySelector<HTMLInputElement>(
                      "#screen input[type=search]",
                    )
                    ?.focus(),
                );
              }}
            >
              <Search size={21} />
            </button>
            <button
              className={alerts > 0 ? "alertDot" : ""}
              aria-label={t("alert")}
              onClick={() => go("alert")}
            >
              <Bell size={21} />
            </button>
            <button
              className="accountIcon"
              aria-label={t("account")}
              onClick={() => go("account")}
            >
              {data.user ? (
                data.user.email[0].toUpperCase()
              ) : (
                <UserRound size={21} />
              )}
            </button>
            {!data.user && page !== "account" && page !== "admin" && !form && (
              <button
                className="signBtn solid"
                onClick={() => {
                  go("account");
                  open("login");
                }}
              >
                {t("login")}
              </button>
            )}
          </div>
        </div>
      </header>
      <main>
        {first && (
          <section className="choose">
            <strong>ଭାଷା ବାଛନ୍ତୁ · भाषा चुनें · Choose language</strong>
            <div>
              {["English", "ଓଡ଼ିଆ", "हिन्दी"].map((n, i) => (
                <button
                  key={n}
                  className={i === lang ? "solid" : ""}
                  onClick={() => {
                    L(i);
                    setPref("lang", String(i));
                    F(false);
                  }}
                >
                  {n}
                </button>
              ))}
              {button("continue", () => {
                setPref("lang", String(lang));
                F(false);
              })}
            </div>
          </section>
        )}
        <div className="utility">
          {page === "home" && !form ? (
            <div className="greeting">
              <h2>
                {t(
                  hour < 6 || hour >= 17
                    ? "evening"
                    : hour < 12
                      ? "morning"
                      : "hello",
                )}
                , {data.user?.email.split("@")[0] || "Odisha"}!{" "}
                <GreetingIcon size={26} />
              </h2>
              <div>
                <CalendarDays size={16} />
                {new Date(today).toLocaleDateString(locale, {
                  timeZone: "Asia/Kolkata",
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </div>
            </div>
          ) : (
            <button
              className="back"
              onClick={() => {
                if (form) {
                  S("");
                  M("");
                  H("");
                  resume("");
                } else if (history.state?.moPage) history.back();
                else go("home");
              }}
            >
              <ArrowLeft size={18} />
              {t(form ? page : "back")}
            </button>
          )}
          <div className="utilityActions">
            {offline ? (
              <small>{t(unavailable ? "serviceDown" : "offline")}</small>
            ) : (
              data.demo && <small>{t("demo")}</small>
            )}
            {admin &&
              page !== "admin" &&
              page !== "account" &&
              !form &&
              link("admin")}
            <Reader
              context={[page, form, lang, !!report.name, adminTab].join(":")}
              t={t}
            />
          </div>
        </div>
        <div id="screen">
          {page !== "home" && !form && <h1>{t(page)}</h1>}
          {local && (privateKinds.includes(page) || page === "account") && (
            <details className="device">
              <summary>{t("local")}</summary>
              {t("warning")} {button("leave", toggle)}
              <a
                download="mo-chasa.json"
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(JSON.stringify(records))
                }
              >
                {t("download")}
              </a>
            </details>
          )}
          {msg && (!authPage || msg === "changed") && (
            <p className="notice" role="status">
              {t(msg)} {msg === "sent" && link("requests")}
            </p>
          )}
          {content()}
        </div>
        <footer>
          {brand.name && (
            <p>
              {brand.name} · {brand.address} · {brand.hours}{" "}
              <a href={"tel:+91" + brand.phone}>{brand.phone}</a>{" "}
              <a href={"https://wa.me/91" + brand.whatsapp}>WhatsApp</a>
            </p>
          )}
        </footer>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (import.meta.env.PROD && "serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
