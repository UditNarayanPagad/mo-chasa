import { useEffect, useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  Package,
  BookOpen,
  ClipboardList,
  Tractor,
  Newspaper,
  ArrowUpRight,
  Plus,
  Download,
  Printer,
  TriangleAlert,
  Store,
  ArrowRight,
  History,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { type Row, Picture, photoFor, productName, matches } from "./resources";
import { api, problem } from "./session";
import { exportCsv, money, offsetDay, shortDate } from "./reports";
import { labels } from "./labels";

const tabs = {
  overview: LayoutDashboard,
  inventoryTab: Package,
  requests: ClipboardList,
  books: BookOpen,
  rentalPlan: Tractor,
  posts: Newspaper,
};
type Tab = keyof typeof tabs;
type T = (key: string) => string;
type Props = {
  t: T;
  today: string;
  locale: string;
  rows: Row[];
  movements: Row[];
  brand: Row;
  open: (kind: string, row?: Row) => void;
  remove: (r: Row) => void;
  tab: string;
  select: (tab: string, requestId?: number | string) => void;
  reload: () => Promise<void>;
  requests: ReactNode;
  posts: ReactNode;
};
type Entry = {
  id: number;
  day: string;
  type: string;
  product: number | null;
  name: string;
  pack: string | null;
  quantity: number | null;
  paise: number;
  paidOn: string | null;
  note: string;
  requestId: number | null;
  voidOn: string | null;
};
const format = (cents: number) =>
  "₹" +
  (cents / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const price = (r: Row) => Number(r.price);
const income = (r: Entry) => ["sale", "rental"].includes(r.type);
const stockState = (p: Row) =>
  p.availability === "ask"
    ? "unpriced"
    : Number(p.stock) === 0
      ? "out"
      : Number(p.stock) <= Number(p.reorder ?? 5)
        ? "lowStock"
        : "inStockLabel";
const total = (rows: Entry[]) => rows.reduce((v, r) => v + r.paise, 0);
const types = ["sale", "purchase", "overhead", "damage"];
export function Admin({
  t,
  locale,
  today,
  rows,
  movements,
  open,
  remove,
  brand,
  tab,
  select,
  reload,
  requests,
  posts,
}: Props) {
  const [month, changeMonth] = useState(today.slice(0, 7));
  const [ledger, setLedger] = useState<{ month: string; records: Entry[] }>();
  const [loadingError, fail] = useState("");
  const [busy, lock] = useState(false),
    [feedback, say] = useState("");
  const [filter, show] = useState("all"),
    [query, search] = useState(""),
    [byDay, day] = useState("");
  const [action, setAction] = useState(""),
    [selected, pick] = useState(""),
    [qty, count] = useState("1");
  const [op, setOp] = useState("");
  const [receipt, print] = useState<Entry>();
  const [range, slide] = useState(today),
    [debts, due] = useState(false);
  const products = rows.filter((r) => r.kind === "product");
  const sellable = products.filter(
    (p) => p.category !== "machine" && p.availability !== "ask",
  );
  const product = sellable.find((r) => String(r.id) === selected);
  const available = products.filter((p) => Number(p.stock) > 0);
  const pending = rows.filter(
    (r) =>
      ["booking", "reservation", "help", "enquiry"].includes(String(r.kind)) &&
      !r.status,
  );
  const rentals = rows.filter(
    (r) => r.kind === "booking" && (!r.status || r.status === "accepted"),
  );
  const attention = products.filter((r) =>
    ["lowStock", "out"].includes(stockState(r)),
  );
  const visible = products.filter(
    (p) =>
      (filter === "all" ||
        filter === stockState(p) ||
        (filter === "attention" && attention.includes(p))) &&
      matches(query, p.name, productName(p), p.pack, labels[p.category]),
  );
  useEffect(() => {
    let valid = true;
    fail("");
    api("books?month=" + month)
      .then((r) => {
        if (valid) setLedger(r);
      })
      .catch((e) => {
        if (valid) fail(problem(e, "books"));
      });
    return () => {
      valid = false;
    };
  }, [rows, month]);
  const ready = ledger?.month === month && !loadingError;
  const entries = ready ? ledger.records : [];
  const current = entries.filter((r) => r.day.startsWith(month));
  const active = current.filter((r) => !r.voidOn);
  const credit = entries.filter((r) => income(r) && !r.paidOn && !r.voidOn);
  const filtered = debts
    ? credit
    : current.filter(
        (r) =>
          (!byDay || r.day === byDay) &&
          matches(query, r.name, r.note, r.id, t(r.type)),
      );
  const summary = (tab === "books" ? filtered : active).filter(
    (r) => !r.voidOn,
  );
  const sales = summary.filter(income);
  const printed = receipt;
  function jump(to: Tab, category = "all", requestId?: number | string) {
    if (to === "overview") changeMonth(today.slice(0, 7));
    show(category);
    search("");
    say("");
    setAction("");
    print(undefined);
    due(false);
    day("");
    select(to, requestId);
    scrollTo(0, 0);
  }
  function start(type: string, r?: Row) {
    setAction(type);
    pick(String(r?.id || sellable[0]?.id || ""));
    setOp(crypto.randomUUID());
    count("1");
    say("");
    print(undefined);
  }
  async function submit(body: object) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await api("books", body);
      setAction("");
      print(undefined);
      const d = (body as Row).date;
      if (d) changeMonth(String(d).slice(0, 7));
      day("");
      search("");
      say("recorded");
      await reload();
    } catch (e) {
      say(problem(e, "books"));
    } finally {
      lock(false);
    }
  }
  const loader = loadingError ? (
    <p role="alert">
      {t(loadingError)} <button onClick={reload}>{t("refreshList")}</button>
    </p>
  ) : !ready ? (
    <p role="status">{t("loading")}</p>
  ) : null;
  function metrics(
    values: [string, number | string, typeof Store, () => void][],
  ) {
    return (
      <div className="statTiles">
        {values.map(([k, v, Icon, go]) => (
          <button key={k} onClick={go}>
            <Icon />
            <span>{t(k)}</span>
            <strong>{v}</strong>
            <ArrowUpRight size={16} />
          </button>
        ))}
      </div>
    );
  }
  const find = (
    <input
      type="search"
      placeholder={t("search")}
      aria-label={t("search")}
      value={query}
      onChange={(e) => search(e.target.value)}
    />
  );
  const table = (
    <div className="inventoryRows">
      {visible.map((r) => {
        const state = stockState(r);
        return (
          <div className="inventoryRow" key={r.id}>
            <Picture index={photoFor(r)} alt="" />
            <div>
              <h3>{t(productName(r))}</h3>
              <small>
                {t(String(r.category))} {r.pack && " · " + r.pack}
              </small>
            </div>
            <div className={"pill " + state}>
              {t(state)}
              {r.stock !== undefined && " · " + r.stock}
            </div>
            <strong>{r.price !== undefined ? money(price(r)) : "—"}</strong>
            <div className="actions">
              <button onClick={() => open("product", r)}>{t("edit")}</button>
              {sellable.includes(r) && (
                <button onClick={() => start("purchase", r)}>
                  {t("restock")}
                </button>
              )}
              <button className="danger" onClick={() => remove(r)}>
                {t("remove")}
              </button>
            </div>
          </div>
        );
      })}
      {!visible.length && <p>{t("noMatch")}</p>}
    </div>
  );
  const graph = Array.from({ length: 7 }, (_, i) => {
    const date = offsetDay(today, i - 6);
    return {
      date,
      amount: total(active.filter((r) => r.day === date && income(r))),
    };
  }).filter((p) => p.date.startsWith(month));
  const peak = Math.max(...graph.map((r) => r.amount), 1);
  const rank = products
    .map((p) => ({ p, total: rows.filter((r) => r.product === p.id).length }))
    .filter((x) => x.total)
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  return (
    <div className="ownerLayout">
      <aside>
        <div className="ownerBrand">
          <Store />
          {brand.name || "Mo Chasa"}
        </div>
        {(Object.keys(tabs) as Tab[]).map((k) => {
          const Icon = tabs[k];
          return (
            <button
              key={k}
              aria-label={t(k)}
              aria-current={tab === k ? "page" : undefined}
              className={tab === k ? "active" : ""}
              onClick={() => jump(k)}
            >
              <Icon size={20} />
              {t(k)}
              {k === "requests" && pending.length > 0 && (
                <strong>{pending.length}</strong>
              )}
            </button>
          );
        })}
      </aside>
      <div className="ownerContent">
        <div className="sectionTitle">
          <h2>{t(tab)}</h2>
          {tab === "inventoryTab" && (
            <button className="solid" onClick={() => open("product")}>
              <Plus />
              {t("add")}
            </button>
          )}
          {tab === "overview" && (
            <button
              className="solid"
              onClick={() => {
                jump("books");
                start("sale");
              }}
            >
              <Plus />
              {t("sale")}
            </button>
          )}
        </div>
        {feedback && !action && (
          <p role="status" className="notice">
            {t(feedback)}
          </p>
        )}
        {tab === "overview" && (
          <>
            {metrics([
              ["product", products.length, Package, () => jump("inventoryTab")],
              [
                "lowOrOut",
                attention.length,
                TriangleAlert,
                () => jump("inventoryTab", "attention"),
              ],
              [
                "pending",
                pending.length,
                ClipboardList,
                () => jump("requests"),
              ],
              ["rentalPlan", rentals.length, Tractor, () => jump("rentalPlan")],
            ])}
            <div className="ownerTwin">
              <article>
                <div className="sectionTitle">
                  <h3>{t("monthSales")}</h3>
                  <button aria-label={t("books")} onClick={() => jump("books")}>
                    <ArrowUpRight />
                  </button>
                </div>
                {loader || (
                  <>
                    <strong className="bigValue">{format(total(sales))}</strong>
                    {total(sales) > 0 ? (
                      <div className="bars">
                        {graph.map(({ date, amount }) => (
                          <div key={date}>
                            <small>{format(amount)}</small>
                            <div
                              style={{
                                height: Math.max((amount / peak) * 100, 2),
                              }}
                            />
                            {shortDate(date, locale)}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>{t("noSales")}</p>
                    )}
                    <p>
                      {t("outstanding")} · {format(total(credit))}
                    </p>
                  </>
                )}
              </article>
              <article>
                <h3>{t("stockOverview")}</h3>
                {["inStockLabel", "lowStock", "out", "unpriced"].map((k) => (
                  <button
                    className="jumpRow"
                    key={k}
                    onClick={() => jump("inventoryTab", k)}
                  >
                    <i className={k} />
                    {t(k)}
                    <strong>
                      {products.filter((p) => stockState(p) === k).length}
                    </strong>
                    <ArrowRight size={16} />
                  </button>
                ))}
              </article>
              <article>
                <h3>{t("waiting")}</h3>
                {pending.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    className="jumpRow"
                    onClick={() => jump("requests", "all", r.id)}
                  >
                    #{r.id} · {r.name || t(String(r.kind))}
                    <ArrowRight size={16} />
                  </button>
                ))}
                {!pending.length && <p>{t("caughtUp")}</p>}
              </article>
              <article>
                <h3>{t("popularItems")}</h3>
                {rank.map(({ p, total }) => (
                  <div className="jumpRow" key={p.id}>
                    <Picture index={photoFor(p)} alt="" />
                    {t(productName(p))}
                    <strong>{total}</strong>
                  </div>
                ))}
                {!rank.length && <p>{t("noRequests")}</p>}
              </article>
            </div>
          </>
        )}
        {tab === "inventoryTab" && (
          <>
            <div className="subText">
              {t("stockValue")} ·{" "}
              {money(
                available.reduce(
                  (s, p) =>
                    s +
                    (p.category === "machine" ? 0 : Number(p.stock) * price(p)),
                  0,
                ),
              )}{" "}
              · {t("thresholdHelp")}
            </div>
            <div className="bar">
              {find}
              <select
                aria-label={t("stock")}
                value={filter}
                onChange={(e) => show(e.target.value)}
              >
                {[
                  "all",
                  "attention",
                  "inStockLabel",
                  "lowStock",
                  "out",
                  "unpriced",
                ].map((k) => (
                  <option key={k} value={k}>
                    {t(k)}
                  </option>
                ))}
              </select>
              <button
                disabled={!visible.length}
                onClick={() =>
                  exportCsv("inventory-" + today, [
                    [
                      "ID",
                      "Product",
                      "Category",
                      "Pack",
                      "Stock",
                      "Price INR",
                      "Reorder level",
                      "Status",
                    ],
                    ...visible.map((p) => [
                      p.id,
                      p.name,
                      p.category,
                      p.pack,
                      p.stock,
                      p.price,
                      p.reorder ?? 5,
                      stockState(p),
                    ]),
                  ])
                }
              >
                <Download size={18} /> CSV
              </button>
            </div>
            {table}
            <details>
              <summary>
                <History size={18} /> {t("movements")}
              </summary>
              {movements.map((m) => (
                <p key={m.id}>
                  {m.created} UTC · {m.actor}
                  <br />
                  <strong>{m.name}</strong> · {t(String(m.reason))}{" "}
                  {Number(m.delta) > 0 ? "+" : ""}
                  {m.delta} · {t("stock")} {m.balance}
                </p>
              ))}
              {!movements.length && <p>{t("empty")}</p>}
            </details>
          </>
        )}
        {tab === "books" && (
          <>
            <div className="filters">
              {types.map((k) => (
                <button
                  key={k}
                  className={k === "sale" ? "solid" : ""}
                  onClick={() => start(k)}
                >
                  <Plus size={17} />
                  {t(k)}
                </button>
              ))}
            </div>
            <div className="bar">
              <input
                type="month"
                aria-label={t("month")}
                value={month}
                max={today.slice(0, 7)}
                disabled={debts}
                onChange={(e) => {
                  if (e.target.value) {
                    changeMonth(e.target.value);
                    day("");
                  }
                }}
              />
              <input
                type="date"
                value={byDay}
                aria-label={t("date")}
                disabled={debts}
                max={today}
                onChange={(e) => {
                  day(e.target.value);
                  if (e.target.value) changeMonth(e.target.value.slice(0, 7));
                }}
              />
              <button
                aria-pressed={debts}
                className={debts ? "solid" : ""}
                onClick={() => {
                  due(!debts);
                  search("");
                  day("");
                }}
              >
                {t("outstanding")} ({credit.length})
              </button>
            </div>
            {loader || (
              <>
                {!debts && (
                  <div className="bookSummary">
                    {[
                      ["sales", total(sales)],
                      [
                        "purchase",
                        total(summary.filter((r) => r.type === "purchase")),
                      ],
                      [
                        "overhead",
                        total(summary.filter((r) => r.type === "overhead")),
                      ],
                      ["due", total(sales.filter((r) => !r.paidOn))],
                    ].map(([key, n]) => (
                      <div key={key}>
                        {t(String(key))}
                        <strong>{format(Number(n))}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <div className="bar">
                  {!debts && find}
                  <button
                    disabled={!filtered.length}
                    onClick={() =>
                      exportCsv("book-" + (debts ? "unpaid" : month), [
                        [
                          "ID",
                          "Date",
                          "Type",
                          "Product",
                          "Pack",
                          "Quantity",
                          "Total INR",
                          "Paid on",
                          "Request",
                          "Notes",
                          "Voided on",
                        ],
                        ...filtered.map((r) => [
                          r.id,
                          r.day,
                          r.type,
                          r.name,
                          r.pack,
                          r.quantity,
                          r.paise / 100,
                          r.paidOn,
                          r.requestId,
                          r.note,
                          r.voidOn,
                        ]),
                      ])
                    }
                  >
                    <Download size={18} /> CSV
                  </button>
                </div>
                <div className="inventoryRows">
                  {filtered.map((r) => (
                    <div key={r.id} className="bookRow">
                      <div>
                        <strong>
                          #{r.id} · {t(r.type === "sale" ? "sales" : r.type)}{" "}
                          {r.requestId &&
                            " · " + t("requests") + " #" + r.requestId}
                        </strong>
                        <div>
                          {r.day} · {r.name} {r.quantity && " × " + r.quantity}{" "}
                          {r.pack}
                        </div>
                        {r.note && <small>{r.note}</small>}
                      </div>
                      <div>
                        <strong>
                          {r.type !== "damage" && format(r.paise)}
                        </strong>
                        <span className="pill">
                          {r.voidOn
                            ? t("voided")
                            : r.type === "damage"
                              ? ""
                              : t(r.paidOn ? "paid" : "due")}
                        </span>
                      </div>
                      <div className="actions">
                        {!r.voidOn && (
                          <>
                            {income(r) && !r.paidOn && (
                              <button
                                disabled={busy}
                                onClick={() =>
                                  confirm(
                                    t("settle") + " · " + format(r.paise) + "?",
                                  ) && submit({ type: "settle", id: r.id })
                                }
                              >
                                {t("settle")}
                              </button>
                            )}
                            {income(r) && r.paidOn && (
                              <button onClick={() => print(r)}>
                                <Printer size={17} />
                                {t("receipt")}
                              </button>
                            )}
                            {!r.requestId && (
                              <button
                                className="danger"
                                disabled={busy}
                                onClick={() =>
                                  confirm(t("voidHelp") + " #" + r.id + "?") &&
                                  submit({ type: "void", id: r.id })
                                }
                              >
                                {t("void")}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  {!filtered.length && <p>{t("empty")}</p>}
                </div>
              </>
            )}
          </>
        )}
        {tab === "requests" && requests}
        {tab === "posts" && posts}
        {tab === "rentalPlan" && (
          <>
            <div className="bar">
              <button
                aria-label={t("prevWeek")}
                onClick={() => slide(offsetDay(range, -7))}
              >
                <ChevronLeft />
              </button>
              <input
                type="date"
                value={range}
                aria-label={t("date")}
                onChange={(e) => e.target.value && slide(e.target.value)}
              />
              <button onClick={() => slide(today)}>{t("today")}</button>
              <button
                aria-label={t("nextWeek")}
                onClick={() => slide(offsetDay(range, 7))}
              >
                <ChevronRight />
              </button>
            </div>
            <article>
              {Array.from({ length: 7 }, (_, i) => {
                const date = offsetDay(range, i);
                const items = rows.filter(
                  (r) =>
                    r.kind === "booking" &&
                    r.date === date &&
                    (!r.status ||
                      ["accepted", "fulfilled"].includes(String(r.status))),
                );
                return (
                  <div className="rentalLine" key={date}>
                    <strong>{shortDate(date, locale)}</strong>
                    <div>
                      {items.length
                        ? items.map((r) => (
                            <button
                              key={r.id}
                              onClick={() => jump("requests", "all", r.id)}
                            >
                              #{r.id} {r.name} ·{" "}
                              {t(String(r.status || "pending"))}
                            </button>
                          ))
                        : "—"}
                    </div>
                  </div>
                );
              })}
            </article>
          </>
        )}
      </div>
      {action && (
        <Modal close={() => setAction("")} t={t} title={t(action)} busy={busy}>
          {action !== "overhead" && !product ? (
            <p>{t("configureFirst")}</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const d = new FormData(e.currentTarget);
                const move = action !== "overhead";
                submit({
                  key: op,
                  type: action,
                  date: d.get("date"),
                  note: d.get("note"),
                  product: move ? product?.id : undefined,
                  revision: move ? product?.revision : undefined,
                  quantity: move ? Number(qty) : undefined,
                  paise: Math.round(Number(d.get("amount")) * 100),
                  paid: d.get("paid") === "on",
                });
              }}
            >
              {action !== "overhead" && (
                <>
                  <label>
                    {t("product")}
                    <select
                      value={selected}
                      onChange={(e) => pick(e.target.value)}
                    >
                      {sellable.map((r) => (
                        <option key={r.id} value={r.id}>
                          {t(productName(r))} · {t("stock")} {r.stock} {r.pack}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t("quantity")}
                    <input
                      type="number"
                      name="quantity"
                      min="1"
                      step="1"
                      max={action === "purchase" ? 1e9 : Number(product?.stock)}
                      value={qty}
                      onChange={(e) => count(e.target.value)}
                      required
                    />
                  </label>
                </>
              )}
              {action === "sale" ? (
                <>
                  <h3>
                    {t("total")} ·{" "}
                    {format(Math.round(price(product!) * 100) * Number(qty))}
                  </h3>
                  <label>
                    <input type="checkbox" name="paid" defaultChecked />
                    {t("paid")}
                  </label>
                </>
              ) : (
                action !== "damage" && (
                  <label>
                    {t("total")} ₹
                    <input
                      name="amount"
                      type="number"
                      step=".01"
                      min=".01"
                      max="1000000000"
                      required
                    />
                  </label>
                )
              )}
              <label>
                {t("date")}
                <input
                  type="date"
                  name="date"
                  max={today}
                  defaultValue={today}
                  required
                />
              </label>
              <label>
                {t(action === "purchase" ? "supplierNote" : "notes")}
                <input
                  name="note"
                  maxLength={180}
                  required={["overhead", "damage"].includes(action)}
                />
              </label>
              {feedback && <p role="alert">{t(feedback)}</p>}
              <button disabled={busy} className="solid">
                {t(busy ? "working" : "save")}
              </button>
            </form>
          )}
        </Modal>
      )}
      {printed && (
        <Modal
          t={t}
          close={() => print(undefined)}
          title={t("receipt") + " #" + printed.id}
        >
          <h2>{brand.name || "Mo Chasa"}</h2>
          <div>
            {brand.address} {brand.phone}
          </div>
          <p>
            {printed.day} ·{" "}
            {t(printed.type === "sale" ? "sales" : printed.type)}
          </p>
          <h3>
            {printed.name} · {printed.pack} × {printed.quantity}
          </h3>
          <h2>{format(printed.paise)}</h2>
          <p>
            {t("paid")} · {printed.paidOn}
          </p>
          <p>{t("receiptInfo")}</p>
          <button className="solid" onClick={() => window.print()}>
            <Printer />
            {t("print")}
          </button>
        </Modal>
      )}
    </div>
  );
}
function Modal({
  t,
  title,
  children,
  close,
  busy,
}: {
  t: T;
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
}) {
  return (
    <dialog
      aria-label={title}
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="sectionTitle">
        <h2>{title}</h2>
        <button disabled={busy} onClick={close}>
          {t("cancel")}
        </button>
      </div>
      {children}
    </dialog>
  );
}
