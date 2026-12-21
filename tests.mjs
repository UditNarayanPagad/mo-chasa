import { reportsFromFile } from "./mandi.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { calculate, formulas } from "./math.mjs";
import { chromium } from "playwright-core";
test("all calculators", () => {
  const expected = [
    0.809371,
    4,
    4,
    4,
    4,
    8,
    4,
    4,
    6,
    4,
    0,
    1,
    4,
    1,
    5000,
    0,
    "1970-01-03",
  ];
  formulas.forEach((f, i) =>
    assert.equal(
      calculate(
        i,
        f[1].split(",").map(() => 2),
      ),
      expected[i],
    ),
  );
  assert.equal(calculate(11, [1, 0]), null);
  assert.equal(calculate(1, [-1, 0]), null);
});
const origin = "http://127.0.0.1:5198";
const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: "5198",
  DATA_DIR: mkdtempSync("/tmp/mo-"),
};
function client() {
  let cookie = "";
  return async (path = "state", body, status = 200) => {
    const res = await fetch(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, "x-mo": "1", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(res.status, status, path);
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    if (res.ok) return res.json();
  };
}
test("Production", async (t) => {
  const server = spawn(process.execPath, ["server.mjs"], {
    env,
    stdio: "inherit",
  });
  t.after(() => server.kill());
  await new Promise((r) => setTimeout(r, 700));
  await t.test("privacy, admin and reservations", async () => {
    const a = client(),
      b = client(),
      c = client();
    assert.deepEqual((await a()).rows, []);
    const account = (email) => ({
      email,
      password: "example-only-123",
      register: true,
    });
    await a("auth", account("a@example.org"));
    await b("auth", account("b@example.org"));
    await c("auth", account("c@example.org"));
    await b("save", {
      kind: "farm",
      crop: "Rice",
      area: 2,
      date: "2025-09-01",
      name: "My plot",
      location: "Puri",
    });
    assert.equal((await c()).rows.length, 0);
    await c("remove", { id: (await b()).rows[0].id }, 403);
    const item = {
      kind: "product",
      category: "machine",
      name: "Pump",
      stock: 1,
      price: 45,
    };
    await a("save", item, 403);
    execFileSync(process.execPath, ["server.mjs", "promote", "a@example.org"], {
      env,
    });
    await a("auth", { ...account("a@example.org"), register: false });
    await a("save", item);
    const order = {
      kind: "booking",
      product: (await a()).rows[0].id,
      date: "2099-02-12",
      notes: "AM",
    };
    await b("save", order);
    await c("save", order);
    const rows = (await a()).rows;
    assert.equal(rows.length, 3);
    await b("decision", { id: rows[0].id, status: "accepted" }, 403);
    await a("decision", { id: rows[0].id, status: "accepted" });
    await a("decision", { id: rows[1].id, status: "accepted" }, 409);
    const report = {
      name: "test",
      location: "Puri",
      date: "2026-01-01",
      source: "test",
      price: 100,
    };
    await b("import", { kind: "market", reports: [report] }, 403);
    await a("import", { kind: "market", reports: [report, {}] }, 400);
    await a("import", { kind: "market", reports: [report] });
    assert.equal(
      (await a("import", { kind: "market", reports: [report] })).added,
      0,
    );
    assert.equal((await c()).rows.filter((r) => r.kind === "market").length, 1);
    await b("logout", {});
    assert.equal((await b()).user, undefined);
  });
  await t.test(
    "Field associations stay private and shop replies reach the sender",
    async () => {
      const a = client(),
        b = client(),
        c = client();
      for (const [session, email] of [
        [a, "a@example.org"],
        [b, "b@example.org"],
        [c, "c@example.org"],
      ])
        await session("auth", {
          email,
          password: "example-only-123",
          register: false,
        });
      const fieldId = (await b()).rows.find((row) => row.kind === "farm").id;
      const entry = {
        kind: "activity",
        name: "North well",
        event: "irrigation",
        quantity: 150,
        measure: "L",
        notes: "Morning",
        date: "2026-01-10",
        fieldId,
      };
      await c("save", entry, 403);
      await b("save", entry);
      await b("remove", { id: fieldId }, 409);
      assert.equal(
        (await b()).rows.find((row) => row.kind === "activity").quantity,
        150,
      );
      assert.equal(
        (await a()).rows.some((row) => row.kind === "activity"),
        false,
      );
      await b("save", { kind: "help", notes: "Is compost available?" });
      const id = (await a()).rows.find((row) => row.kind === "help").id;
      await a("decision", { id, status: "accepted" }, 400);
      await a("decision", {
        id,
        status: "accepted",
        reply: "Available on request",
      });
      assert.equal(
        (await b()).rows.find((row) => row.id === id).reply,
        "Available on request",
      );
      assert.equal(
        (await c()).rows.some((row) => row.id === id),
        false,
      );
      await c("weather?lat=200&lon=88", undefined, 400);
    },
  );
  await t.test("browser layouts, assessment, offline calculator", async () => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
      args: ["--no-sandbox"],
    });
    try {
      const p = await browser.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(7000);
      await p.route("**/api/weather?*", (r) =>
        r.fulfill({ status: 503, body: "" }),
      );
      await p.goto(origin);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().click();
      await click("English");
      for (const width of [
        320, 360, 375, 390, 412, 768, 1024, 1366, 1440, 1920,
      ]) {
        await p.setViewportSize({ width, height: 850 });
        assert.ok(
          await p.evaluate(() => document.body.scrollWidth <= innerWidth),
          String(width),
        );
        if ([360, 1366].includes(width))
          await p.screenshot({ path: "/tmp/mo" + width + ".png" });
      }
      for (const [code, label] of [
        ["1", "ମୋ ଖେତ"],
        ["2", "मेरा खेत"],
        ["0", "My farm"],
      ]) {
        await p.locator("header select").selectOption(code);
        await p.getByRole("button", { name: label, exact: true }).waitFor();
      }
      await click("Account");
      await click("Sign in");
      await p.locator("[name=email]").fill("a@example.org");
      await p.locator("[name=password]").fill("example-only-123");
      await click("Sign in");
      await click("Manage shop");
      assert.equal(new URL(p.url()).pathname, "/admin");
      await p.reload();
      await click("Inventory");
      await click("Add");
      await p.locator("[name=name]").fill("Test seed");
      await p.locator("[name=reservable]").check();
      await p.locator("[name=stock]").fill("100");
      await p.locator("[name=price]").fill("20");
      await click("Save");

      await p
        .getByRole("heading", { name: "Test seed", exact: true })
        .waitFor();
      await p
        .locator("summary")
        .filter({ hasText: "Recent stock changes" })
        .click();
      await p
        .locator("details p")
        .filter({ hasText: /Test seed.*100/ })
        .first()
        .waitFor();
      await p.screenshot({ path: "/tmp/admin.png" });
      await click("Account");
      await click("Sign out");
      await p.locator(".hero").waitFor();
      await click("Shop");
      await p.getByText("Pump", { exact: true }).waitFor();
      await p.screenshot({ path: "/tmp/shop.png" });
      await click("Reserve for pickup");
      await p.fill("[name=email]", "b@example.org");
      await p.fill("[name=password]", "example-only-123");
      await click("Sign in");
      await p.fill("[name=quantity]", "4");
      await click("Save");
      await p.getByText(/Request sent for review/).waitFor();
      await click("Requests");
      const reservation = p.locator("article").filter({ hasText: "Test seed" });
      await reservation.getByText(/Pending/).waitFor();
      await click("Account");
      await click("Sign out");
      await p.locator(".hero").waitFor();
      await click("Sign in");
      await p.fill("[name=email]", "a@example.org");
      await p.fill("[name=password]", "example-only-123");
      await click("Sign in");
      await click("Requests");
      await reservation.getByRole("button", { name: "Accepted" }).click();
      await reservation.getByText(/b@example.org.*Accepted/).waitFor();
      await click("Shop");
      await reservation.getByText(/96/).waitFor();
      await click("Account");
      await click("Sign out");
      await p.locator(".hero").waitFor();

      await click("Home");
      await p.locator(".hero button").click();
      await p.locator("input[type=file]").setInputFiles("public/icon.png");
      await p.locator("form img").evaluate((img) => img.decode());
      await p.screenshot({ path: "/tmp/scan.png" });
      for (const k of ["crop", "age", "color", "part", "last"])
        await p.locator("[name=" + k + "]").fill(k === "age" ? "23" : "test");
      await p.locator("[name=bugs]").check();
      await click("Check symptoms");
      await p.getByText(/Possible insect/).waitFor();
      await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await p.reload();
      await p.context().setOffline(true);
      await p.reload();
      await click("Calculator");
      await p.locator("input").fill("2");
      await p.locator("form button").click();
      assert.equal(await p.locator("output").textContent(), "0.809371");
      await click("My farm");
      await click("Use this device only");
      await click("Add");
      for (const [k, v] of Object.entries({
        name: "My field",
        crop: "Paddy",
        area: "2",
        location: "Puri",
      }))
        await p.locator("[name=" + k + "]").fill(v);
      await click("Save");
      await p.getByText("My field").waitFor();
      await p.reload();
      await click("My farm");
      await click("Use this device only");
      await p.getByText("My field").waitFor();
      // Use the installed shell with all browser networking disabled.
      await click("Field diary");
      await click("Sowing");
      assert.equal(await p.inputValue("[name=crop]"), "Paddy");
      for (const [k, v] of Object.entries({
        variety: "Swarna",
        growth: "Seedling",
        material: "Certified seed",
        conditions: "Moist soil",
        labour: "2",
        notes: "West bund",
      }))
        await p.fill("[name=" + k + "]", v);
      await click("Save");
      await p.getByText(/Certified seed/).waitFor();
      await click("Scan crop · Paddy");
      await p.locator("input[type=file]").setInputFiles("public/icon.png");
      await p.locator("form img").evaluate((img) => img.decode());
      assert.equal(await p.inputValue("[name=crop]"), "Paddy");
      for (const [k, v] of Object.entries({
        part: "Leaf",
        color: "Yellow",
        last: "None",
      }))
        await p.fill("[name=" + k + "]", v);
      await p.check("[name=spots]");
      await p.check("[name=recent]");
      await click("Check symptoms");
      await p
        .locator(".scanResult")
        .getByText(/After rain/)
        .waitFor();
      assert.equal(await p.locator(".scanResult .googleLink").count(), 0);
      await click("Save");
      await p.getByText("Saved", { exact: true }).waitFor();
      await p.reload();
      await click("My farm");
      await click("Use this device only");
      await click("Field diary");
      await p.getByText(/Moist soil/).waitFor();
      await p.locator(".fieldOverview details summary").click();
      await p
        .locator(".fieldOverview details")
        .getByText(/After rain/)
        .waitFor();
      await click("Home");
      await click("Weather");
      await p.getByRole("searchbox").fill("୭୫୨୧୦୧");
      await click("Balianta · Khordha · 752101");
      await p
        .locator(".forecast")
        .getByText(/Balianta/)
        .waitFor();
      await p.context().setOffline(false);
      await click("More");
      await click("Crop checks");
      const googleURL = new URL(
        await p.locator("article .googleLink").first().getAttribute("href"),
      );
      assert.equal(googleURL.host, "www.google.com");
      assert.match(googleURL.searchParams.get("q"), /Paddy Leaf Yellow/);
      assert.ok(!googleURL.searchParams.get("q").includes("My field"));

      await click("Account");
      await click("Sign in");
      await p.fill("[name=email]", "b@example.org");
      await p.fill("[name=password]", "example-only-123");
      await click("Sign in");
      p.once("dialog", (d) => d.accept());
      await click("Copy device records into this account");
      await p.getByText(/New records copied/).waitFor();
      await click("My farm");
      await p.getByText("My field", { exact: true }).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
});

test("Mandi exports retain source, units and date and exclude request metadata", () => {
  const row = {
    state: "Odisha",
    market: "Test",
    district: "Puri",
    commodity: "Paddy",
    arrival_date: "06/02/2026",
    modal_price: "1234",
  };
  const parse = (r) =>
    reportsFromFile(
      "market",
      { records: [r], metadata: "private" },
      "2026-03-03",
    );
  const [price] = parse(row);
  assert.equal(price.date, "2026-02-06");
  assert.equal(price.price, 1234);
  assert.match(price.name, /quintal/);
  assert.match(price.source, /AGMARKNET/);
  assert.equal(price.metadata, undefined);
  for (const invalid of [
    { arrival_date: "07/12/2026" },
    { arrival_date: "31/02/2026" },
    { modal_price: "" },
    { modal_price: -1 },
  ])
    assert.throws(() => parse({ ...row, ...invalid }));
});
