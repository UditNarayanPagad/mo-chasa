import { transaction } from "./commerce.mjs";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { getConnInfo } from "@hono/node-server/conninfo";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";

const derive = promisify(scrypt);
const random = () => randomBytes(32).toString("hex");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
const password = z
  .string()
  .min(10)
  .max(128)
  .refine((v) => v.trim().length >= 10);
const form = z.object({
  email,
  password: z.string().min(1).max(128),
  register: z.boolean(),
});
const lifetime = 86400000;

async function hashPassword(value, salt) {
  // Keep compatibility with the original Node scrypt parameters for existing accounts.
  const params = salt.startsWith("v2:")
    ? { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 }
    : {};
  return derive(value, salt, 64, params);
}
async function matches(user, value) {
  const computed = await hashPassword(value, user?.salt || "v2:" + random());
  return !!user && timingSafeEqual(computed, user.hash);
}
export function accounts(app, db, { preview, secure }) {
  db.exec(`CREATE INDEX IF NOT EXISTS session_owner ON sessions(email);
 CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
 CREATE TABLE IF NOT EXISTS recovery(email TEXT PRIMARY KEY, code_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, actor TEXT, action TEXT, record_id INTEGER, created TEXT DEFAULT CURRENT_TIMESTAMP);`);
  const sql = (s) => db.prepare(s);
  const audit = (who, event) =>
    sql("INSERT INTO audit(actor,action) VALUES(?,?)").run(who, event);
  const find = (addr) => sql("SELECT * FROM users WHERE email=?").get(addr);
  const rates = new Map(),
    grants = new Map();
  const cookie = { httpOnly: true, secure, sameSite: "Lax", path: "/" };
  const limit = (key, n, ms) => {
    const now = Date.now();
    let bucket = rates.get(key);
    if (!bucket || bucket.until <= now) {
      bucket = { n: 0, until: now + ms };
      rates.set(key, bucket);
    }
    return ++bucket.n > n;
  };
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of rates) if (v.until <= now) rates.delete(k);
    for (const [k, v] of grants) if (v.until <= now) grants.delete(k);
    sql("DELETE FROM sessions WHERE expires<=?").run(now);
  }, 60000).unref();
  let active = 0;
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    const tab = preview ? c.req.header("x-mo-session") : undefined;
    const id = digest(tab || getCookie(c, "mo") || "");
    c.set("id", id);
    const user = sql(
      "SELECT users.email,role FROM users JOIN sessions USING(email) WHERE token=? AND expires>?",
    ).get(id, Date.now());
    c.set("user", user);
    if (c.req.method !== "GET") {
      if (
        c.req.header("x-mo") !== "1" ||
        c.req.header("sec-fetch-site") === "cross-site"
      )
        return c.body(null, 403);
      if (
        !c.req
          .header("content-type")
          ?.toLowerCase()
          .startsWith("application/json")
      )
        return c.body(null, 415);
      const ip = getConnInfo(c).remote.address || "unknown";
      if (
        limit("ip:" + ip, 300, 60000) ||
        (user && limit("user:" + user.email, 120, 60000))
      )
        return c.body(null, 429);
    }
    return next();
  });
  app.use("/api/*", bodyLimit({ maxSize: 65536 }));
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "POST") {
      let value;
      try {
        value = await c.req.json();
      } catch {
        return c.body(null, 400);
      }
      if (!value || typeof value !== "object" || Array.isArray(value))
        return c.body(null, 400);
      if (["/api/auth", "/api/security", "/api/recover"].includes(c.req.path)) {
        const addr =
          c.get("user")?.email ||
          String(value.email || "")
            .trim()
            .toLowerCase();
        if (active >= 4 || limit("password:" + digest(addr), 15, 5 * 60000))
          return c.body(null, 429);
        active++;
        try {
          return await next();
        } finally {
          active--;
        }
      }
    }
    return next();
  });
  function revoke(addr) {
    sql("DELETE FROM sessions WHERE email=?").run(addr);
    sql("DELETE FROM recovery WHERE email=?").run(addr);
  }
  app.post("/api/auth", async (c) => {
    const result = form.safeParse(await c.req.json());
    if (!result.success) return c.body(null, 400);
    const { email: addr, password: pw, register } = result.data;
    const user = find(addr);
    if (register) {
      if (!password.safeParse(pw).success) return c.body(null, 400);
      const salt = "v2:" + random();
      const hash = await hashPassword(pw, salt);
      if (
        !sql("INSERT OR IGNORE INTO users(email,salt,hash) VALUES(?,?,?)").run(
          addr,
          salt,
          hash,
        ).changes
      )
        return c.body(null, 409);
    } else if (!(await matches(user, pw)) || find(addr)?.salt !== user.salt)
      return c.body(null, 401);
    sql("DELETE FROM sessions WHERE token=?").run(c.get("id"));
    const sid = random(),
      id = digest(sid);
    sql("INSERT INTO sessions VALUES(?,?,?)").run(
      id,
      addr,
      Date.now() + lifetime,
    );
    setCookie(c, "mo", sid, { ...cookie, maxAge: lifetime / 1000 });
    // Only the private Cloud preview may exchange a one-use, short-lived ticket
    // for a separate tab session when the gateway does not pass cookies.
    let ticket;
    if (preview && c.req.header("x-mo-client") === "browser") {
      ticket = random();
      grants.set(digest(ticket), { until: Date.now() + 45000, id });
    }
    return c.json({ email: addr, ticket });
  });
  if (preview)
    app.post("/api/tab", async (c) => {
      const { ticket } = await c.req.json();
      if (typeof ticket !== "string") return c.body(null, 400);
      const key = digest(ticket),
        grant = grants.get(key);
      grants.delete(key);
      if (!grant || grant.until <= Date.now()) return c.body(null, 401);
      const token = random();
      const result = sql(
        "UPDATE sessions SET token=? WHERE token=? AND expires>?",
      ).run(digest(token), grant.id, Date.now());
      if (!result.changes) return c.body(null, 401);
      return c.json({ token });
    });
  app.post("/api/logout", (c) => {
    sql("DELETE FROM sessions WHERE token=?").run(c.get("id"));
    deleteCookie(c, "mo", cookie);
    return c.json(true);
  });
  app.post("/api/security", async (c) => {
    const addr = c.get("user")?.email;
    if (!addr) return c.body(null, 401);
    const {
      action,
      password: pw,
      replacement,
      confirmEmail,
    } = await c.req.json();
    const user = find(addr);
    if (
      typeof pw !== "string" ||
      pw.length > 128 ||
      !(await matches(user, pw)) ||
      find(addr)?.salt !== user.salt
    )
      return c.body(null, 403);
    if (
      !sql(
        "SELECT 1 FROM sessions WHERE token=? AND email=? AND expires>?",
      ).get(c.get("id"), addr, Date.now())
    )
      return c.body(null, 401);
    if (action === "delete") {
      if (confirmEmail !== addr || user.role !== "farmer")
        return c.body(null, 403);
      return transaction(db, () => {
        if (
          sql(
            "SELECT 1 FROM records WHERE owner=? AND kind IN ('booking','reservation') AND COALESCE(data->>'status','pending') IN ('pending','accepted')",
          ).get(addr)
        )
          return c.body(null, 409);
        revoke(addr);
        sql(
          "DELETE FROM records WHERE owner=? AND kind IN ('farm','task','expense','assessment','activity','booking','reservation','help','enquiry')",
        ).run(addr);
        sql("UPDATE records SET owner='shop' WHERE owner=?").run(addr);
        sql("UPDATE inventory_log SET actor='removed' WHERE actor=?").run(addr);
        sql("UPDATE audit SET actor='removed' WHERE actor=?").run(addr);
        sql("DELETE FROM transfers WHERE owner=?").run(addr);
        sql("DELETE FROM users WHERE email=?").run(addr);
        deleteCookie(c, "mo", cookie);
        return c.json(true);
      });
    }
    if (action === "code") {
      const code = randomBytes(16).toString("hex");
      sql("INSERT OR REPLACE INTO recovery(email,code_hash) VALUES(?,?)").run(
        addr,
        digest(code),
      );
      audit(addr, "generate recovery code");
      return c.json({ code });
    }
    if (action === "revoke") {
      sql("DELETE FROM sessions WHERE email=? AND token<>?").run(
        addr,
        c.get("id"),
      );
      audit(addr, "sign out other sessions");
      return c.json(true);
    }
    if (action !== "change" || !password.safeParse(replacement).success)
      return c.body(null, 400);
    const salt = "v2:" + random();
    const hash = await hashPassword(replacement, salt);
    if (
      !sql("UPDATE users SET salt=?,hash=? WHERE email=? AND salt=?").run(
        salt,
        hash,
        addr,
        user.salt,
      ).changes
    )
      return c.body(null, 409);
    revoke(addr);
    audit(addr, "password changed");
    deleteCookie(c, "mo", cookie);
    return c.json(true);
  });
  app.post("/api/recover", async (c) => {
    const result = z
      .object({
        email,
        code: z
          .string()
          .trim()
          .toLowerCase()
          .regex(/^[a-f0-9]{32}$/),
        password,
      })
      .safeParse(await c.req.json());
    if (!result.success) return c.body(null, 400);
    const { email: addr, password: pw, code } = result.data;
    const salt = "v2:" + random();
    const hash = await hashPassword(pw, salt);
    if (
      !sql("DELETE FROM recovery WHERE email=? AND code_hash=?").run(
        addr,
        digest(code),
      ).changes
    )
      return c.body(null, 401);
    sql("UPDATE users SET salt=?,hash=? WHERE email=?").run(salt, hash, addr);
    revoke(addr);
    audit(addr, "recovered account");
    return c.json(true);
  });
}
