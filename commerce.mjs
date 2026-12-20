import { ledger } from "./ledger.mjs";
// Synchronous sections only. Never yield the SQLite connection mid-transaction.
export function transaction(db, write) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    if (result instanceof Promise) throw Error("Asynchronous transaction");
    db.exec(result instanceof Response && !result.ok ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export const requests = ["booking", "enquiry", "help", "reservation"];
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
const day = 86400000;
export function commerce(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS inventory_log(
 id INTEGER PRIMARY KEY, actor TEXT NOT NULL, product INTEGER NOT NULL,
 name TEXT NOT NULL, delta INTEGER, balance INTEGER, reason TEXT NOT NULL,
 created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS record_type ON records(kind);
 CREATE INDEX IF NOT EXISTS reservations_due ON records(json_extract(data,'$.expires')) WHERE kind='reservation';`);
  const sql = (s) => db.prepare(s);
  const readProduct = (id) => {
    const row = sql(
      "SELECT data FROM records WHERE kind='product' AND id=?",
    ).get(id);
    return row && JSON.parse(row.data);
  };
  const update = (id, data) =>
    sql("UPDATE records SET data=? WHERE id=?").run(JSON.stringify(data), id);
  const log = (actor, product, item, delta, reason) =>
    sql(
      "INSERT INTO inventory_log(actor,product,name,delta,balance,reason) VALUES(?,?,?,?,?,?)",
    ).run(actor, product, item.name, delta, item.stock ?? 0, reason);
  const book = ledger(app, db, {
    transaction,
    readProduct,
    update,
    log,
    today,
  });
  const history = () =>
    sql("SELECT * FROM inventory_log ORDER BY id DESC LIMIT 100").all();
  function adjust(actor, order, sign, reason) {
    const p = readProduct(order.product);
    if (
      !p ||
      !Number.isInteger(p.stock) ||
      (sign < 0 &&
        (!p.reservable ||
          p.category === "machine" ||
          p.stock < order.quantity ||
          order.price !== p.price ||
          order.pack !== p.pack))
    )
      return false;
    const delta = sign * order.quantity;
    p.stock += delta;
    p.revision = (p.revision || 0) + 1;
    update(order.product, p);
    log(actor, order.product, p, delta, reason);
    return true;
  }
  const due =
    "SELECT id,data FROM records WHERE kind='reservation' AND json_extract(data,'$.expires')<=? AND COALESCE(data->>'status','pending') IN ('pending','accepted')";
  function expire() {
    const now = Date.now();
    if (!sql(due).get(now)) return;
    transaction(db, () => {
      for (const row of sql(due).all(now)) {
        const d = JSON.parse(row.data);
        if (d.status === "accepted" && !adjust("system", d, 1, "holdExpired"))
          throw Error("Missing inventory");
        update(row.id, { ...d, status: "holdExpired" });
      }
    });
  }
  const active = (id) =>
    sql(
      `SELECT 1 FROM records WHERE kind IN ('booking','enquiry','reservation') AND data->>'product'=? AND COALESCE(data->>'status','pending') IN ('pending','accepted') AND (kind!='enquiry' OR data->>'status' IS NULL)`,
    ).get(id);
  function saveProduct(c, id, item, add) {
    const actor = c.get("user").email;
    if (item.category === "machine") delete item.reservable;
    const old = id ? readProduct(id) : undefined;
    if (id && !old) return c.body(null, 404);
    if (
      old &&
      ((old.revision || 0) !== (item.revision || 0) ||
        (active(id) &&
          (old.category !== item.category ||
            old.name !== item.name ||
            (old.availability !== "ask" && old.pack !== item.pack))))
    )
      return c.body(null, 409);
    if (
      old?.category === "machine" &&
      sql(
        "SELECT 1 FROM records WHERE kind='booking' AND data->>'product'=? AND data->>'date'>=? AND data->>'status' IN ('accepted','fulfilled') GROUP BY data->>'date' HAVING count(*)>?",
      ).get(id, today(), item.stock)
    )
      return c.body(null, 409);
    item.revision = (old?.revision || 0) + 1;
    if (old) update(id, item);
    else id = add(actor, "product", item).lastInsertRowid;
    log(actor, id, item, item.stock - (old?.stock || 0), old ? "edit" : "add");
    return c.json(true);
  }
  function removeProduct(c, id) {
    const p = readProduct(id);
    if (!p) return;
    if (c.get("user")?.role !== "admin") return c.body(null, 403);
    if (active(id)) return c.body(null, 409);
    log(c.get("user").email, id, { ...p, stock: 0 }, -(p.stock || 0), "remove");
  }
  function request(c, kind, d) {
    const item = readProduct(d.product);
    if (!item) return c.body(null, 404);
    if (
      kind === "booking" &&
      (item.category !== "machine" ||
        d.date < today() ||
        (item.availability !== "ask" && !item.stock))
    )
      return c.body(null, 409);
    if (kind === "reservation") {
      if (
        item.category === "machine" ||
        !item.reservable ||
        !(item.stock >= d.quantity) ||
        item.revision !== d.revision
      )
        return c.body(null, 409);
      if (!Number.isSafeInteger(Math.round(item.price * 100) * d.quantity))
        return c.body(null, 400);
      d.price = item.price;
      d.pack = item.pack;
      d.expires = Date.now() + day;
      delete d.revision;
    }
    if (kind === "booking" || kind === "reservation") {
      const existing = sql(
        "SELECT data FROM records WHERE kind=? AND owner=? AND data->>'product'=? AND COALESCE(data->>'status','pending') IN ('pending','accepted')",
      ).all(kind, c.get("user").email, d.product);
      if (
        existing.some(
          (r) => kind === "reservation" || JSON.parse(r.data).date === d.date,
        )
      )
        return c.body(null, 409);
    }
    d.name = item.name;
  }
  app.post("/api/decision", async (c) => {
    const user = c.get("user");
    const { id, status, reply } = await c.req.json();
    if (
      !user ||
      (!["admin", "staff"].includes(user.role) && status !== "cancelled")
    )
      return c.body(null, 403);
    if (
      !Number.isSafeInteger(id) ||
      !["accepted", "declined", "fulfilled", "cancelled"].includes(status) ||
      (reply !== undefined && (typeof reply !== "string" || reply.length > 500))
    )
      return c.body(null, 400);
    expire();
    return transaction(db, () => {
      const row = sql(
        "SELECT * FROM records WHERE id=? AND kind IN ('booking','help','enquiry','reservation')",
      ).get(id);
      if (!row) return c.body(null, 404);
      if (!["admin", "staff"].includes(user.role) && row.owner !== user.email)
        return c.body(null, 403);
      const d = JSON.parse(row.data);
      const inventory = ["reservation", "booking"].includes(row.kind);
      if (
        d.status
          ? !(
              d.status === "accepted" &&
              inventory &&
              ["cancelled", "fulfilled"].includes(status)
            )
          : status === "fulfilled"
      )
        return c.body(null, 409);
      if (
        ["enquiry", "help"].includes(row.kind) &&
        status === "accepted" &&
        !reply?.trim()
      )
        return c.body(null, 400);
      if (row.kind === "reservation") {
        if (status === "accepted") {
          if (!adjust(user.email, d, -1, status)) return c.body(null, 409);
          d.expires = Date.now() + 2 * day;
        } else {
          if (
            status === "cancelled" &&
            d.status === "accepted" &&
            !adjust(user.email, d, 1, status)
          )
            return c.body(null, 409);
          delete d.expires;
        }
      }
      if (row.kind === "booking" && status === "accepted") {
        const count = sql(
          "SELECT count(*) n FROM records WHERE kind='booking' AND data->>'product'=? AND data->>'date'=? AND data->>'status' IN ('accepted','fulfilled')",
        ).get(d.product, d.date).n;
        const item = readProduct(d.product);
        if (
          d.date < today() ||
          item?.category !== "machine" ||
          count >= (item.stock || 0)
        )
          return c.body(null, 409);
        d.price = item.price;
      }
      if (status === "fulfilled" && !book.fulfilled(id, row.kind, d))
        return c.body(null, 409);
      if (reply?.trim() && status !== "cancelled") d.reply = reply.trim();
      update(id, { ...d, status });
      sql("INSERT INTO audit(actor,action,record_id) VALUES(?,?,?)").run(
        user.email,
        status,
        id,
      );
      return c.json(true);
    });
  });
  return { expire, history, request, saveProduct, removeProduct };
}
