import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { forecast, dayInIndia } from "./forecast.mjs";

function sample(now) {
  const timeseries = [];
  for (let i = 0; i < 24 * 9; i += i < 48 ? 1 : 6) {
    const details = {
      air_temperature: 23 + (i % 5),
      relative_humidity: 75,
      wind_speed: 2.5,
    };
    const period = {
      details: { precipitation_amount: 6 },
      summary: { symbol_code: "rain" },
    };
    const data = { instant: { details }, next_6_hours: period };
    if (i < 48)
      data.next_1_hours = {
        ...period,
        details: { precipitation_amount: 1, probability_of_precipitation: 45 },
      };
    timeseries.push({ time: new Date(now + i * 3600000).toISOString(), data });
  }
  return {
    properties: {
      meta: { updated_at: new Date(now).toISOString() },
      timeseries,
    },
  };
}
test("Seven IST dates, no duplicate rain, no invented probabilities or stale forecasts", () => {
  const now = Date.parse("2026-02-20T19:00Z");
  const model = sample(now);
  const view = forecast(model, now);
  assert.equal(dayInIndia(now), "2026-02-21");
  assert.equal(view.days.length, 7);
  assert.equal(view.days[6].date, "2026-02-27");
  assert.deepEqual(
    view.days.map((d) => d.rain),
    Array(7).fill(24),
  );
  assert.equal(view.current.wind, 9);
  assert.equal(view.days[4].points[0].chance, undefined);
  assert.throws(() => forecast(model, now + 2 * 86400000));
  model.properties.timeseries.length = 10;
  assert.throws(() => forecast(model, now));
});

test("Demo preview", async (t) => {
  const root = "http://127.0.0.1:5197";
  const server = spawn(process.execPath, ["server.mjs", "preview", "--demo"], {
    env: {
      ...process.env,
      PORT: "5197",
      NODE_ENV: "development",
      DATA_DIR: mkdtempSync("/tmp/mo-features-"),
    },
    stdio: "inherit",
  });
  t.after(() => server.kill());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  t.after(() => browser.close());
  for (let i = 0; i < 20; i++) {
    try {
      if ((await fetch(root)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  async function setup() {
    const p = await browser.newPage({
      viewport: { width: 360, height: 800 },
      serviceWorkers: "block",
    });
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(() => {
      localStorage.lang = "0";
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          speak(u) {
            window.voice = u;
          },
          cancel() {
            window.voice = null;
          },
        },
      });
    });
    await p.route("**/api/weather?*", (r) =>
      r.fulfill({ status: 503, body: "" }),
    );
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const more = async (name) => {
      await click("More");
      await click(name);
    };
    const fill = async (fields) => {
      for (const [k, v] of Object.entries(fields))
        await p.locator("[name=" + k + "]").fill(v);
    };
    const check = async (key) => {
      assert.equal(
        await p.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
        key,
      );
      assert.deepEqual(errors, []);
      if (process.env.CAPTURE)
        await p.screenshot({ path: "/tmp/view-" + key + ".jpg" });
    };
    await p.goto(root);
    await p.locator(".hero").waitFor();
    return { p, click, more, fill, check };
  }
  await t.test(
    "Six-digit passwords work across browsers, five digits fail before submission",
    async () => {
      const { p, click, fill } = await setup();
      const account = { email: "six@example.org", password: "018463" };
      let calls = 0;
      p.on("request", (req) => {
        if (req.url().endsWith("/api/auth")) calls++;
      });
      await click("Account");
      await click("Create account");
      await fill({ ...account, password: "01846" });
      await click("Create account");
      await p
        .locator('.auth [role="alert"]')
        .filter({ hasText: "6–128" })
        .waitFor();
      assert.equal(calls, 0);
      await fill(account);
      await click("Create account");
      await p.getByText(account.email, { exact: true }).waitFor();
      await click("Sign out");
      await p.locator(".hero").waitFor();
      await p.close();
      const other = await setup();
      await other.click("Sign in");
      await other.fill(account);
      await other.click("Sign in");
      await other.p.locator(".auth").waitFor({ state: "hidden" });
      await other.click("Account");
      await other.p.getByText(account.email, { exact: true }).waitFor();
      await other.p.close();
    },
  );
  await t.test(
    "Four digit PIN stays bound to the registering browser",
    async () => {
      const { p, click, fill } = await setup();
      const account = { email: "+919876543210", password: "0246" };
      const sent = [];
      p.on("request", (req) => {
        if (req.url().endsWith("/api/auth"))
          sent.push(req.postDataJSON().password);
      });
      await click("Account");
      await click("Create account");
      await fill(account);
      await click("Create account");
      await p.getByText(account.email, { exact: true }).waitFor();
      await click("Sign out");
      await p.locator(".hero").waitFor();
      await p.reload();
      await click("Sign in");
      await fill({ ...account, password: "0247" });
      await click("Sign in");
      await p.getByText(/email or password is incorrect/).waitFor();
      await fill({ ...account, email: "98765 43210" });
      await click("Sign in");
      await p.locator(".auth").waitFor({ state: "hidden" });
      await click("Account");
      await p.getByText(account.email, { exact: true }).waitFor();
      assert.equal(sent.length, 3);
      assert.equal(sent[0], sent[2]);
      assert.notEqual(sent[0], sent[1]);
      assert.ok(sent.every((x) => x.length > 32));
      await p.close();
      const other = await setup();
      await other.click("Sign in");
      await other.fill(account);
      await other.click("Sign in");
      await other.p.getByText(/browser where you created this PIN/).waitFor();
      await other.p.close();
    },
  );
  await t.test(
    "Shop groups, images, search, stop reading and cancel on navigation",
    async () => {
      const { p, click, more, check } = await setup();
      await click("Shop");
      await p.locator(".product").first().waitFor();
      const titles = await p.locator("main h2").allTextContents();
      assert.deepEqual(titles, [
        "Fertilizers (10)",
        "Seeds (4)",
        "Equipment for sale (2)",
        "Spare parts (4)",
        "Other (2)",
        "Machinery rentals (2)",
      ]);
      assert.equal(await p.locator(".product [role=img]").count(), 24);
      await check("shop");
      await click("Equipment for sale");
      assert.equal(await p.locator(".product").count(), 2);
      assert.equal(await p.locator(".product .supplyArt").count(), 2);
      assert.equal(
        await p
          .locator(".product")
          .getByRole("button", { name: "Enquire" })
          .count(),
        2,
      );
      await click("Spare parts");
      assert.equal(await p.locator(".product").count(), 4);
      await click("Fertilizers");
      assert.equal(await p.locator(".cropFit").count(), 10);
      await click("All");

      await click("Favourites · Compost");
      await click("Local updates");
      await p
        .locator(".attentionPanel")
        .getByText("Compost", { exact: false })
        .first()
        .click();
      assert.equal(await p.locator(".product h3").textContent(), "Compost");
      await click("More");
      await p.getByRole("searchbox").fill("rice");
      await p
        .locator(".productSearch")
        .getByText("Paddy seed", { exact: false })
        .first()
        .click();
      assert.equal(await p.locator(".product h3").textContent(), "Paddy seed");
      await p.getByRole("searchbox").fill("");
      await click("Favourites");
      assert.equal(await p.locator(".product").count(), 1);
      await click("Favourites");
      await p.getByLabel("Max price ₹").fill("20");
      assert.equal(await p.locator(".product").count(), 1);
      await p.getByLabel("Max price ₹").fill("");
      await p.locator(".compareItem input").nth(0).check();
      await p.locator(".compareItem input").nth(1).check();
      assert.equal(await p.locator(".comparison p").count(), 2);
      await click("Clear selection");
      await p.getByRole("searchbox").fill("rice");
      assert.equal(await p.locator(".product h3").textContent(), "Paddy seed");
      await p.getByRole("searchbox").fill("");
      await click("Read aloud");
      await click("Stop reading");
      assert.equal(await p.evaluate(() => window.voice), null);
      await click("Read aloud");
      await click("More");
      await p.waitForFunction(() => window.voice === null);
      await p.getByRole("searchbox").fill("pm kisan");
      await click("Schemes");
      await p.getByRole("heading", { name: "PM-KISAN" }).waitFor();
      await p.getByRole("button", { name: "Bookmarks · PM-KISAN" }).click();
      await p.getByRole("searchbox").fill("");
      await click("Bookmarks");
      assert.equal(await p.locator(".gallery article").count(), 1);
      await check("scheme");
      await more("Library");
      assert.equal(await p.locator(".gallery article").count(), 16);
      await p.getByRole("searchbox").fill("brinjal");
      assert.equal(await p.locator(".gallery article").count(), 1);
      await click("More");
      await click("Library");
      await p.getByRole("searchbox").fill("eggplant");
      await p.locator(".gallery article button").last().click();
      assert.equal(await p.locator("[name=crop]").inputValue(), "Brinjal");
      await p.close();
    },
  );
  await t.test(
    "Field diary, automatic links, dated work, yield and searchable costs",
    async () => {
      const { p, click, fill, check } = await setup();
      await click("My farm");
      await click("Use this device only");
      await click("Add");
      await fill({
        name: "East plot",
        area: "2",
        crop: "Paddy",
        date: "2025-01-01",
        location: "Puri",
        target: "2025-06-01",
        variety: "Local",
      });
      await click("Save");
      await p.getByText("East plot", { exact: true }).waitFor();
      await click("Field diary");
      await click("Harvest");
      assert.equal(await p.locator("[name=fieldId]").inputValue(), "1");
      await fill({ quantity: "80", notes: "First picking" });
      await click("Save");
      await p.getByText(/First picking/).waitFor();
      await p.getByRole("searchbox").fill("no match");
      await p.getByText(/No matches/).waitFor();
      await p.getByRole("searchbox").fill("picking");
      await p.getByText(/First picking/).waitFor();
      await check("diary");
      await click("My farm");
      await p.getByText(/40 kg\//).waitFor();
      await click("+ Farm tasks");
      await fill({ name: "Check bund" });
      await click("Save");
      await click("+ Expense book");
      await fill({ name: "Water", amount: "25" });
      await click("Save");
      await p.getByText("₹-25", { exact: true }).waitFor();
      await check("plot");
      await click("Farm tasks");
      await click("Mark complete");
      await p.getByText("Mark planned").waitFor();
      await p.close();
    },
  );
  await t.test(
    "Town results, weather failover by consent and seven-day view with test data",
    async () => {
      const { p, click, more, check } = await setup();
      const hits = [];
      await p.route("https://api.met.no/**", (r) => {
        hits.push(r.request().url());
        return r.fulfill({
          json: sample(Date.now()),
          headers: { "access-control-allow-origin": "*" },
        });
      });
      await click("Weather");
      await p.getByText(/Forecast unavailable/).waitFor();
      await check("offline");
      assert.equal(hits.length, 0);
      await click("Load from MET Norway");
      await p.locator(".week").waitFor();
      assert.equal(await p.locator(".week article").count(), 7);
      assert.match(hits[0], /lat=20.272&lon=85.834/);
      await p.getByRole("searchbox").fill("Cutta");
      await click("Cuttack · Odisha");
      await p.locator(".week").waitFor();
      assert.match(hits.at(-1), /lat=20.465/);
      await check("forecast");
      await p.getByText(/Next 24 hours/).click();
      assert.equal(await p.locator(".hour").count(), 24);
      await click("Home");
      await click("Weather");
      await p.locator(".week").waitFor();
      assert.equal(hits.length, 2);
      await p.context().grantPermissions(["geolocation"]);
      await p.context().setGeolocation({ latitude: 12.96, longitude: 80.22 });
      const forecast = p.waitForRequest((r) =>
        r.url().includes("lat=12.96&lon=80.22"),
      );
      await click("Use my location");
      await forecast;
      await p
        .locator(".forecast h2")
        .filter({ hasText: "Near Perungudi · Tamil Nadu" })
        .waitFor();
      await check("gps");
      await p.close();
    },
  );
  await t.test("Market prices and offer calculator", async () => {
    const { p, more, click, fill, check } = await setup();
    await more("Market prices");
    await click("Add price");
    await fill({
      name: "Maize",
      price: "23",
      location: "Puri",
      source: "Test",
    });
    await p.locator("[name=measure]").selectOption("kg");
    await click("Save on this device");
    await p.getByText(/₹2300/).waitFor();
    await check("market");
    await p.locator("summary").click();
    await p.locator("details input").first().fill("2300");
    await p.locator("details input").nth(1).fill("20");
    assert.equal(await p.locator("output").first().textContent(), "₹2,280");
    await p.close();
  });
});
