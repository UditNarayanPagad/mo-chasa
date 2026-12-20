import { z } from "zod";

const amount = z.number().int().positive().max(100_000_000_000);
const id = z.number().int().positive();
const note = z.string().trim().max(180);
const entry = z.object({
  key: z.uuid(),
  date: z.iso.date(),
  note: note.default(""),
});
const movement = entry.extend({
  product: id,
  revision: id,
  quantity: id.max(1e9),
});
const schema = z.discriminatedUnion("type", [
  movement.extend({ type: z.literal("sale"), paid: z.boolean() }),
  movement.extend({ type: z.literal("purchase"), paise: amount }),
  movement.extend({ type: z.literal("damage"), note: note.min(1) }),
  entry.extend({
    type: z.literal("overhead"),
    note: note.min(1),
    paise: amount,
  }),
]);

// Money is stored as integer paise. Only the owner may read or write the books.
// Fulfilment is called inside the existing decision transaction, including for staff.
export function ledger(
  app,
  db,
  { transaction, readProduct, update, log, today },
) {
  db.exec(`CREATE TABLE IF NOT EXISTS shop_book(
 id INTEGER PRIMARY KEY, op TEXT NOT NULL UNIQUE, day TEXT NOT NULL,
 type TEXT NOT NULL, product INTEGER, name TEXT NOT NULL, pack TEXT,
 quantity INTEGER, paise INTEGER NOT NULL, paidOn TEXT, note TEXT NOT NULL,
 requestId INTEGER UNIQUE, voidOn TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS shop_days ON shop_book(day);
 CREATE INDEX IF NOT EXISTS shop_unpaid ON shop_book(paidOn) WHERE paidOn IS NULL AND voidOn IS NULL;`);
  const sql = (s) => db.prepare(s);
  const insert = sql(
    `INSERT INTO shop_book(op,day,type,product,name,pack,quantity,paise,paidOn,note,requestId) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const audit = (c, action, ref) =>
    sql("INSERT INTO audit(actor,action,record_id) VALUES(?,?,?)").run(
      c.get("user").email,
      action,
      ref,
    );
  const fromProduct = (p, n) =>
    Math.round((p.price + Number.EPSILON) * 100) * n;
  function fulfilled(requestId, kind, d) {
    const quantity = d.quantity ?? 1;
    const paise = fromProduct(d, quantity);
    if (!Number.isSafeInteger(paise) || paise < 0) return false;
    insert.run(
      "request-" + requestId,
      today(),
      kind === "booking" ? "rental" : "sale",
      d.product,
      d.name,
      d.pack ?? null,
      quantity,
      paise,
      paise ? null : today(),
      "",
      requestId,
    );
    return true;
  }
  app.use("/api/books", async (c, next) => {
    if (c.get("user")?.role !== "admin") return c.body(null, 403);
    return next();
  });
  app.get("/api/books", (c) => {
    const month = c.req.query("month") || today().slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return c.body(null, 400);
    // Include older unpaid sales so the operator can settle them from any month.
    const records =
      sql(`SELECT id,day,type,product,name,pack,quantity,paise,paidOn,note,requestId,voidOn FROM shop_book
 WHERE day BETWEEN ? AND ? OR (paidOn IS NULL AND voidOn IS NULL AND type IN ('sale','rental'))
 ORDER BY day DESC,id DESC`).all(month + "-01", month + "-31");
    return c.json({ month, records });
  });
  function stock(c, item, product, change, reason) {
    const count = item.stock + change;
    if (!Number.isSafeInteger(count) || count < 0 || count > 1e9) return false;
    item.stock = count;
    item.revision = (item.revision || 0) + 1;
    update(product, item);
    log(c.get("user").email, product, item, change, reason);
    return true;
  }
  app.post("/api/books", async (c) => {
    const input = await c.req.json();
    return transaction(db, () => {
      if (input.type === "settle" || input.type === "void") {
        if (!id.safeParse(input.id).success) return c.body(null, 400);
        const row = sql("SELECT * FROM shop_book WHERE id=?").get(input.id);
        if (!row || row.voidOn) return c.body(null, 409);
        if (input.type === "settle") {
          if (row.paidOn || !["sale", "rental"].includes(row.type))
            return c.body(null, 409);
          sql("UPDATE shop_book SET paidOn=? WHERE id=?").run(today(), row.id);
        } else {
          if (row.requestId) return c.body(null, 409);
          if (row.product) {
            const p = readProduct(row.product);
            if (
              !p ||
              p.category === "machine" ||
              p.name !== row.name ||
              (p.pack ?? null) !== row.pack ||
              !stock(
                c,
                p,
                row.product,
                row.type === "purchase" ? -row.quantity : row.quantity,
                "void",
              )
            )
              return c.body(null, 409);
          }
          sql("UPDATE shop_book SET voidOn=? WHERE id=?").run(today(), row.id);
        }
        audit(c, "book " + input.type, row.id);
        return c.json({ id: row.id });
      }
      const parsed = schema.safeParse(input);
      if (!parsed.success || parsed.data.date > today())
        return c.body(null, 400);
      const d = parsed.data;
      const previous = sql("SELECT * FROM shop_book WHERE op=?").get(d.key);
      if (previous) {
        // A retry can only acknowledge the original contents.
        if (
          previous.voidOn ||
          previous.type !== d.type ||
          previous.day !== d.date ||
          previous.note !== d.note ||
          previous.quantity !== (d.quantity ?? null) ||
          previous.product !== (d.product ?? null) ||
          (d.paise !== undefined && previous.paise !== d.paise) ||
          (d.type === "sale" && d.paid !== !!previous.paidOn)
        )
          return c.body(null, 409);
        return c.json({ id: previous.id });
      }
      let name = "",
        pack = null,
        paise = d.paise ?? 0;
      if (d.type !== "overhead") {
        const item = readProduct(d.product);
        if (
          !item ||
          item.category === "machine" ||
          item.availability === "ask" ||
          item.revision !== d.revision
        )
          return c.body(null, 409);
        name = item.name;
        pack = item.pack ?? null;
        if (d.type === "sale") {
          paise = fromProduct(item, d.quantity);
          if (!amount.safeParse(paise).success) return c.body(null, 400);
        }
        if (
          !stock(
            c,
            item,
            d.product,
            d.type === "purchase" ? d.quantity : -d.quantity,
            d.type,
          )
        )
          return c.body(null, 409);
      }
      const result = insert.run(
        d.key,
        d.date,
        d.type,
        d.product ?? null,
        name,
        pack,
        d.quantity ?? null,
        paise,
        (d.type === "sale" && !d.paid) || d.type === "damage" ? null : d.date,
        d.note,
        null,
      );
      audit(c, "book " + d.type, result.lastInsertRowid);
      return c.json({ id: result.lastInsertRowid });
    });
  });
  return { fulfilled };
}
