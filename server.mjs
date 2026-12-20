import { transfers } from "./transfer.mjs";
import { accounts } from "./accounts.mjs";
import { secureHeaders } from "hono/secure-headers";
import { weather } from "./weather-api.mjs";
import { transaction, commerce, requests } from "./commerce.mjs";
import { DatabaseSync, backup } from "node:sqlite";
import { resolve, sep } from "node:path";
import { mkdirSync, chmodSync, realpathSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { z } from "zod";
const production = process.env.NODE_ENV === "production";
const preview = !production && process.argv[2] === "preview";
const serveBuild = production || preview;
const demo = !production && process.argv.includes("--demo");
if (production && process.argv.includes("--demo"))
  throw Error("Sample data is disabled in production");
process.umask(0o077);
const dir =
  process.env.DATA_DIR ||
  ".data/" +
    (production ? "live" : demo ? "samples" : preview ? "dev" : "local");
mkdirSync(dir, { recursive: true, mode: 0o700 });
if ((realpathSync(dir) + sep).startsWith(resolve("dist") + sep))
  throw Error("Keep DATA_DIR outside dist");
if (
  serveBuild &&
  !["backup", "promote", "staff", "demote", "catalogue"].includes(
    process.argv[2],
  ) &&
  !existsSync("dist/index.html")
)
  throw Error("Run npm run build before serving");
const db = new DatabaseSync(dir + "/farm.db");
db.exec(`PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,salt TEXT,hash BLOB,role TEXT DEFAULT 'farmer');
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT,expires INTEGER);
CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT,kind TEXT,data TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS records_owner ON records(owner,kind);`);
const query = (s) => db.prepare(s);
if (process.argv[2] === "backup") {
  const filename = dir + "/backup-" + Date.now() + ".sqlite";
  await backup(db, filename);
  chmodSync(filename, 0o600);
  const check = new DatabaseSync(filename, { readOnly: true });
  if (check.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw Error("Integrity check failed");
  console.log(filename);
  process.exit();
}
if (["promote", "staff", "demote"].includes(process.argv[2])) {
  const role = { promote: "admin", staff: "staff", demote: "farmer" }[
    process.argv[2]
  ];

  if (!z.email().safeParse(process.argv[3]).success)
    throw Error("Supply a verified registered address");
  process.argv[3] = process.argv[3].toLowerCase();
  transaction(db, () => {
    if (
      !query("UPDATE users SET role=? WHERE email=?").run(role, process.argv[3])
        .changes
    )
      throw Error("Register first");
    query("DELETE FROM sessions WHERE email=?").run(process.argv[3]);
    if (
      query(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='recovery'",
      ).get()
    )
      query("DELETE FROM recovery WHERE email=?").run(process.argv[3]);
    if (
      query(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit'",
      ).get()
    )
      query("INSERT INTO audit(actor,action) VALUES(?,?)").run(
        process.argv[3],
        "CLI role " + role,
      );
  });
  process.exit();
}
const add = (owner, kind, data) =>
  query("INSERT INTO records(owner,kind,data) VALUES(?,?,?)").run(
    owner,
    kind,
    JSON.stringify(data),
  );

const starter = [
  ["Paddy seed", "seed", 45, 20],
  ["Compost", "fert", 16, 50],
  ["Power tiller", "machine", 800, 1],
  ["Water pump", "machine", 450, 1],
  ["Urea", "fert", 260, 16],
  ["DAP", "fert", 1250, 10],
  ["Potash", "fert", 780, 15],
  ["Maize seed", "seed", 115, 32],
  ["Mustard seed", "seed", 85, 25],
  ["Tomato seed", "seed", 60, 45],
  ["Drip irrigation tube", "other", 340, 12],
  ["Hand sickle", "other", 180, 8],
];
const version = query("PRAGMA user_version").get().user_version;
if (
  production &&
  query("SELECT 1 FROM records WHERE owner='demo' AND kind='product'").get()
)
  throw Error("Use a production database without sample products");
if ((!production || process.argv[2] === "catalogue") && version < 3) {
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!demo) {
      // Retire synthetic stock from the old preview without touching user-created entries.
      for (const [name, category, price, stock] of starter) {
        const original = JSON.stringify({ name, category, price, stock });
        query(
          "UPDATE records SET data=?,owner='catalogue' WHERE kind='product' AND owner='demo' AND data=?",
        ).run(
          JSON.stringify({ name, category, availability: "ask" }),
          original,
        );
      }
    }
    if (!version)
      for (const [name, category, price, stock] of starter) {
        if (
          !query(
            "SELECT 1 FROM records WHERE kind='product' AND data->>'name'=?",
          ).get(name)
        )
          add(
            demo ? "demo" : "catalogue",
            "product",
            demo
              ? { name, category, price, stock }
              : { name, category, availability: "ask" },
          );
      }
    db.exec("PRAGMA user_version=3; COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
if (process.argv[2] === "catalogue") process.exit();
const app = new Hono();
if (serveBuild)
  app.use(
    "*",
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        connectSrc: ["'self'", "https://api.met.no"],
        imgSrc: ["'self'", "data:", "blob:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
      xFrameOptions: preview ? false : "DENY",
      crossOriginResourcePolicy: "same-origin",
      referrerPolicy: "no-referrer",
    }),
  );
accounts(app, db, { preview, secure: serveBuild });
app.get("/healthz", (c) => {
  query("SELECT 1").get();
  return c.json({ status: "ok" });
});
const visible = [
  "product",
  "brand",
  "alert",
  "market",
  "weather",
  "article",
  "scheme",
];
const shop = commerce(app, db);
app.use("/api/*", async (c, next) => {
  shop.expire();
  return next();
});
app.get("/api/weather", weather);
app.get("/api/state", (c) => {
  const user = c.get("user");
  const operator = ["staff", "admin"].includes(user?.role);
  const rows = query(
    `SELECT * FROM records WHERE owner=? OR kind IN ('product','brand','alert','market','weather','article','scheme') OR (? AND kind IN ('booking','enquiry','help','reservation')) ORDER BY id DESC`,
  ).all(user?.email || "", Number(operator));
  return c.json({
    user,
    demo,
    shopConfigured: !!query(
      "SELECT 1 FROM users WHERE role IN ('admin','staff')",
    ).get(),
    movements: user?.role === "admin" ? shop.history() : undefined,
    rows: rows.map(({ data, owner, ...r }) => {
      const fields = JSON.parse(data);
      if (user?.role !== "admin") delete fields.reorder;
      return {
        ...r,
        ...fields,
        owner: requests.includes(r.kind) ? owner : undefined,
      };
    }),
  });
});
const str = z.string().trim().min(1).max(500),
  num = z.number().nonnegative().max(1e9),
  date = z.iso.date();
const schemas = {
  product: {
    name: str,
    price: num.multipleOf(0.01),
    reorder: num.int().optional(),
    description: str.optional(),
    stock: num.int(),
    category: z.enum(["fert", "seed", "machine", "other"]),
    image: z.number().int().min(0).max(35).optional(),
    pack: str.optional(),
    revision: num.int().optional(),
    reservable: z.literal("on").optional(),
  },
  brand: {
    name: str,
    phone: z.string().regex(/^\d{10}$/),
    address: str,
    hours: str,
    whatsapp: z.string().regex(/^\d{10}$/),
    logo: z.string().regex(/^\/[\w-]+\.png$/),
  },
  farm: {
    name: str,
    crop: str,
    area: num.positive(),
    budget: num.positive().optional(),
    date,
    location: str,
    variety: str.optional(),
    soilType: str.optional(),
    waterSource: str.optional(),
    target: date.optional(),
    notes: str.optional(),
  },
  expense: {
    fieldId: num.int().positive().optional(),
    name: str,
    amount: num,
    date,
    type: z.enum(["income", "cost"]),
  },
  activity: {
    fieldId: num.int().positive().optional(),
    quantity: num.optional(),
    measure: z.enum(["kg", "L", "mm", "bags", "hoursWorked"]).optional(),
    name: str,
    date,
    event: z.enum(["stage", "irrigation", "fert", "soil", "pests", "harvest"]),
    notes: str,
  },
  task: {
    fieldId: num.int().positive().optional(),
    name: str,
    date,
    status: z.enum(["planned", "done"]).default("planned"),
  },
  assessment: {
    name: str,
    notes: str,
    date: date.optional(),
    fieldId: num.int().positive().optional(),
  },
  market: { name: str, price: num, date, source: str, location: str },
  weather: { name: str, date, source: str, location: str, rain: num.max(100) },
  booking: { product: num.int(), date, notes: str.optional() },
  reservation: {
    product: num.int().positive(),
    quantity: num.int().positive(),
    revision: num.int().positive(),
    notes: str.optional(),
  },
  enquiry: { product: num.int(), notes: str },
  help: { notes: str },
  ...Object.fromEntries(
    ["article", "scheme", "alert"].map((k) => [
      k,
      { name: str, notes: str, source: str, date },
    ]),
  ),
};
transfers(app, db, schemas, add);
app.post("/api/import", async (c) => {
  if (c.get("user")?.role !== "admin") return c.body(null, 403);
  const { kind, reports } = await c.req.json();
  if (!["market", "weather"].includes(kind)) return c.body(null, 400);
  const result = z
    .array(z.object(schemas[kind]))
    .min(1)
    .max(50)
    .safeParse(reports);
  if (!result.success) return c.body(null, 400);
  return transaction(db, () => {
    let added = 0;
    for (const report of result.data) {
      if (
        query("SELECT 1 FROM records WHERE kind=? AND data=?").get(
          kind,
          JSON.stringify(report),
        )
      )
        continue;
      add(c.get("user").email, kind, report);
      added++;
    }
    return c.json({ added });
  });
});
app.post("/api/save", async (c) => {
  const u = c.get("user");
  if (!u) return c.body(null, 401);
  const { kind, id, ...input } = await c.req.json();
  if (
    typeof kind !== "string" ||
    (id !== undefined && (!Number.isSafeInteger(id) || id < 1)) ||
    !Object.hasOwn(schemas, kind) ||
    (visible.includes(kind) && u.role !== "admin")
  )
    return c.body(null, 403);
  const parsed = z.object(schemas[kind]).safeParse(input);
  if (!parsed.success) return c.body(null, 400);
  if (
    kind === "farm" &&
    parsed.data.target &&
    parsed.data.target < parsed.data.date
  )
    return c.body(null, 400);
  return transaction(db, () => {
    if (kind === "product") return shop.saveProduct(c, id, parsed.data, add);
    if (
      parsed.data.fieldId &&
      !query(
        "SELECT 1 FROM records WHERE id=? AND kind='farm' AND owner=?",
      ).get(parsed.data.fieldId, u.email)
    )
      return c.body(null, 403);
    if (parsed.data.product !== undefined) {
      const failure = shop.request(c, kind, parsed.data);
      if (failure) return failure;
    }
    if (id) {
      if (
        requests.includes(kind) ||
        !query(
          "UPDATE records SET data=? WHERE id=? AND kind=? AND (owner=? OR ?)",
        ).run(
          JSON.stringify(parsed.data),
          id,
          kind,
          u.email,
          Number(visible.includes(kind) && u.role === "admin"),
        ).changes
      )
        return c.body(null, 403);
    } else add(u.email, kind, parsed.data);
    return c.json(true);
  });
});
app.post("/api/remove", async (c) => {
  const u = c.get("user"),
    { id } = await c.req.json();
  if (!Number.isSafeInteger(id) || id < 1) return c.body(null, 400);
  return transaction(db, () => {
    const failure = shop.removeProduct(c, id);
    if (failure) return failure;
    if (
      u &&
      query("SELECT 1 FROM records WHERE kind='farm' AND id=? AND owner=?").get(
        id,
        u.email,
      ) &&
      query("SELECT 1 FROM records WHERE owner=? AND data->>'fieldId'=?").get(
        u.email,
        id,
      )
    )
      return c.body(null, 409);
    if (
      !u ||
      !query(
        "DELETE FROM records WHERE id=? AND ((owner=? AND kind IN ('farm','expense','task','assessment','activity')) OR (? AND kind IN ('product','brand','weather','market','alert','scheme','article')))",
      ).run(id, u.email, Number(u.role === "admin")).changes
    )
      return c.body(null, 403);
    return c.json(true);
  });
});
if (serveBuild)
  app.use("*", async (c, next) => {
    if (
      ["/", "/sw.js", "/index.html", "/admin", "/admin/"].includes(c.req.path)
    )
      c.header("Cache-Control", "no-cache");
    if (c.req.path.startsWith("/assets/"))
      c.header("Cache-Control", "public,max-age=31536000,immutable");
    await next();
  });
if (serveBuild)
  for (const route of ["/admin", "/admin/"])
    app.get(route, serveStatic({ path: "./dist/index.html" }));
if (serveBuild) app.use("*", serveStatic({ root: "./dist" }));
const vite = serveBuild
  ? null
  : await (
      await import("vite")
    ).createServer({
      server: {
        middlewareMode: true,
        fs: {
          deny: [
            ".data/**",
            "**/.data/**",
            "**/.env*",
            "**/.git/**",
            "**/*.db*",
            "**/*.sqlite*",
          ],
        },
      },
    });
const api = getRequestListener(app.fetch);
const server = createServer((req, res) =>
  vite && req.url !== "/healthz" && !req.url.startsWith("/api/")
    ? vite.middlewares(req, res)
    : api(req, res),
).listen(
  Number(process.env.PORT || 5173),
  preview ? "0.0.0.0" : process.env.HOST || "127.0.0.1",
);

// Stop accepting requests before closing the database during a rolling restart.
function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 9000).unref();
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
