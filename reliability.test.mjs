import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, request } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const env = {
  ...process.env,
  NODE_ENV: "test",
  PORT: "5196",
  DATA_DIR: mkdtempSync("/tmp/mo-reliability-"),
};
const origin = "http://127.0.0.1:5196";
const pass = () => randomBytes(18).toString("hex");
const password = pass();
const run = (...args) =>
  execFileSync(process.execPath, ["server.mjs", ...args], {
    env,
    encoding: "utf8",
  }).trim();
function client(email) {
  let cookie = "";
  const send = async (path = "state", body, status = 200) => {
    const response = await fetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      headers: { "x-mo": "1", cookie, "content-type": "application/json" },
    });
    if (response.headers.has("set-cookie"))
      cookie = response.headers.get("set-cookie").split(";")[0];
    if (status === null) return response.status;
    assert.equal(response.status, status, path);
    return response.ok ? response.json() : undefined;
  };
  send.auth = (register = false, pw = password, status) =>
    send("auth", { email, register, password: pw }, status);
  send.rows = async (kind) =>
    (await send()).rows.filter((item) => item.kind === kind);
  return send;
}
test("Private preview with real account and stock workflows", async (t) => {
  const server = spawn(process.execPath, ["server.mjs", "preview"], {
    env,
    stdio: "inherit",
  });
  t.after(() => server.kill());
  for (let n = 0; n < 60; n++) {
    if (
      await fetch(origin + "/healthz")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(100);
  }
  const a = client("owner@example.org"),
    b = client("farmer@example.org"),
    c = client("second@example.org"),
    staff = client("staff@example.org");
  await t.test("Unpriced catalogue and private enquiry replies", async () => {
    const state = await a();
    assert.equal(state.demo, false);
    assert.equal(state.rows.length, 12);
    assert(
      state.rows.every(
        (p) =>
          p.availability === "ask" &&
          p.price === undefined &&
          p.stock === undefined,
      ),
    );
    for (const person of [a, b, c, staff]) await person.auth(true);
    run("promote", "owner@example.org");
    run("staff", "staff@example.org");
    assert.equal((await a()).user, undefined);
    await a.auth();
    await staff.auth();
    const seed = state.rows.find((p) => p.category === "seed"),
      machine = state.rows.find((p) => p.category === "machine");
    await b("save", { kind: "enquiry", product: seed.id, notes: "Available?" });
    await b("save", {
      kind: "booking",
      product: machine.id,
      date: "2099-02-12",
    });
    const [{ id }] = await a.rows("enquiry");
    await staff("decision", {
      id,
      status: "accepted",
      reply: "Please call tomorrow.",
    });
    assert.equal((await b.rows("enquiry"))[0].reply, "Please call tomorrow.");
    assert.equal((await c.rows("enquiry")).length, 0);
    const [booking] = await a.rows("booking");
    await a("decision", { id: booking.id, status: "accepted" }, 409);
    await b("decision", { id: booking.id, status: "cancelled" });
    await staff(
      "save",
      { kind: "product", name: "Bag", category: "other", stock: 1, price: 100 },
      403,
    );
  });
  await t.test(
    "Competing approvals, restock, expiry, stale edits and fulfilment",
    async () => {
      const item = {
        kind: "product",
        name: "Bag",
        category: "other",
        stock: 1,
        price: 100,
        reservable: "on",
      };
      await a("save", item);
      const current = async () =>
        (await b.rows("product")).find((p) => p.name === item.name);
      const first = await current();
      const reserve = async (user) =>
        user("save", {
          kind: "reservation",
          product: first.id,
          quantity: 1,
          revision: (await current()).revision,
        });
      await reserve(b);
      await reserve(c);
      const orders = await a.rows("reservation");
      const decide = (id, status, expected) =>
        a("decision", { id, status }, expected);
      assert.deepEqual(
        (
          await Promise.all(orders.map((o) => decide(o.id, "accepted", null)))
        ).sort(),
        [200, 409],
      );
      assert.equal((await current()).stock, 0);
      assert.equal((await a()).movements.length, 2);
      assert.equal((await b()).movements, undefined);
      await a("save", first, 409);
      await a("remove", { id: first.id }, 409);
      const after = await a.rows("reservation");
      const winner = after.find((o) => o.status === "accepted");
      const pending = after.find((o) => !o.status);
      const owner = winner.owner === "farmer@example.org" ? b : c;
      await (owner === b ? c : b)(
        "decision",
        { id: winner.id, status: "cancelled" },
        403,
      );
      await owner("decision", { id: winner.id, status: "cancelled" });
      await owner("decision", { id: winner.id, status: "cancelled" }, 409);
      assert.equal((await current()).stock, 1);
      await decide(pending.id, "accepted");
      const db = new DatabaseSync(env.DATA_DIR + "/farm.db");
      db.prepare(
        "UPDATE records SET data=json_set(data,'$.expires',0) WHERE id=?",
      ).run(pending.id);
      db.close();
      assert.equal((await current()).stock, 1);
      assert.equal(
        (await a.rows("reservation")).find((o) => o.id === pending.id).status,
        "holdExpired",
      );
      await reserve(b);
      const { id } = (await b.rows("reservation"))[0];
      await decide(id, "accepted");
      await decide(id, "fulfilled");
      await decide(id, "cancelled", 409);
      assert.equal((await current()).stock, 0);
    },
  );
  await t.test(
    "Account recovery, password changes and session invalidation",
    async () => {
      const second = client("farmer@example.org");
      await second.auth();
      await b("security", { action: "revoke", password });
      assert.equal((await second()).user, undefined);
      await second.auth();
      const { code } = await b("security", { action: "code", password });
      const replacement = pass();
      const recovery = {
        email: "farmer@example.org",
        password: replacement,
        code,
      };
      await b("recover", recovery);
      assert.equal((await b()).user, undefined);
      assert.equal((await second()).user, undefined);
      await b("recover", recovery, 401);
      await b.auth(false, password, 401);
      await b.auth(false, replacement);
      await b("security", {
        action: "change",
        password: replacement,
        replacement: password,
      });
      assert.equal((await b()).user, undefined);
      await b.auth();
    },
  );
  await t.test("Online SQLite backup can be reopened", () => {
    const path = run("backup");
    const db = new DatabaseSync(path, { readOnly: true });
    assert.equal(db.prepare("SELECT count(*) n FROM users").get().n, 4);
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    db.close();
  });
  await t.test(
    "Guest transfer, ownership, rollback, retries and account removal",
    async () => {
      const email = "guest@example.org",
        user = client(email);
      await user.auth(true);
      const deviceId = crypto.randomUUID();
      const field = {
        id: 3,
        kind: "farm",
        name: "My plot",
        crop: "Paddy",
        location: "Puri",
        date: "2026-09-01",
        area: 1,
      };
      const job = {
        id: 7,
        kind: "task",
        name: "Check field",
        fieldId: 3,
        date: "2026-09-03",
      };
      const send = (rows) => ({ deviceId, rows });
      await user("transfer", send([field, { ...job, fieldId: 77 }]), 409);
      assert.equal((await user.rows("farm")).length, 0);
      assert.equal((await user("transfer", send([job, field]))).added, 2);
      assert.equal((await user("transfer", send([field, job]))).added, 0);
      assert.equal(
        (await user.rows("farm"))[0].id,
        (await user.rows("task"))[0].fieldId,
      );
      assert.equal((await a.rows("farm")).length, 0);
      const deletion = { action: "delete", password, confirmEmail: email };
      await user(
        "security",
        { ...deletion, confirmEmail: "different@example.org" },
        403,
      );
      await user("save", {
        kind: "booking",
        product: (await user.rows("product")).find(
          (r) => r.category === "machine",
        ).id,
        date: "2099-01-01",
      });
      await user("security", deletion, 409);
      await user("decision", {
        id: (await user.rows("booking"))[0].id,
        status: "cancelled",
      });
      await user("security", deletion);
      assert.equal((await user()).user, undefined);
      await user.auth(false, password, 401);
      await user.auth(true);
      assert.equal((await user.rows("farm")).length, 0);
    },
  );
  await t.test(
    "Sign-up resumes a rental, persists after reload and handles bad passwords without cookies",
    async (t) => {
      const proxy = createServer((req, res) => {
        const headers = { ...req.headers };
        delete headers.cookie;
        const up = request(
          {
            hostname: "127.0.0.1",
            port: 5196,
            path: req.url,
            method: req.method,
            headers,
          },
          (resp) => {
            delete resp.headers["set-cookie"];
            res.writeHead(resp.statusCode, resp.headers);
            resp.pipe(res);
          },
        );
        up.on("error", () => res.destroy());
        req.pipe(up);
      });
      await new Promise((r) => proxy.listen(5194, "127.0.0.1", r));
      t.after(() => proxy.close());
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        args: ["--no-sandbox"],
      });
      t.after(() => browser.close());
      const page = await browser.newPage({
        serviceWorkers: "block",
        viewport: { width: 375, height: 760 },
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.setDefaultTimeout(7000);
      await page.route("**/api/weather?*", (r) =>
        r.fulfill({ status: 503, body: "" }),
      );
      await page.goto("http://127.0.0.1:5194/");
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).first().click();
      const fill = async (pw) => {
        await page.locator("[name=email]").fill("browser@example.org");
        await page.locator("[name=password]").fill(pw);
      };
      await click("English");
      await click("Shop");
      await click("Request rental");
      await click("Create account");
      await fill(password);
      await click("Create account");
      await page.locator("[name=date]").fill("2099-09-17");
      await click("Save");
      await page
        .getByText("Request sent for review", { exact: false })
        .waitFor();
      await page.reload();
      await click("Account");
      await click("Requests");
      await page.getByText(/2099-09-17/).waitFor();
      await click("Account");
      await click("Sign out");
      await click("Sign in");
      await fill(pass());
      await click("Sign in");
      await page
        .getByRole("alert")
        .filter({ hasText: /incorrect/ })
        .waitFor();
      await fill(password);
      await click("Sign in");
      await page
        .getByRole("button", { name: "Sign out", exact: true })
        .waitFor();
      assert.equal((await page.context().cookies()).length, 0);
      assert.deepEqual(errors, []);
      const restricted = await browser.newPage({ serviceWorkers: "block" });
      restricted.setDefaultTimeout(5000);
      restricted.on("pageerror", (e) => errors.push(e.message));
      await restricted.addInitScript(() => {
        for (const name of ["localStorage", "sessionStorage"])
          Object.defineProperty(window, name, {
            get() {
              throw new DOMException("Unavailable", "SecurityError");
            },
          });
      });
      await restricted.route("**/api/weather?*", (r) =>
        r.fulfill({ status: 503 }),
      );
      await restricted.goto("http://127.0.0.1:5194/");
      const tap = (name) =>
        restricted.getByRole("button", { name, exact: true }).first().click();
      await tap("English");
      await tap("Sign in");
      await restricted.fill("[name=email]", "browser@example.org");
      await restricted.fill("[name=password]", password);
      await tap("Sign in");
      await restricted
        .getByRole("button", { name: "Sign out", exact: true })
        .waitFor();
      assert.deepEqual(errors, []);
    },
  );
});
