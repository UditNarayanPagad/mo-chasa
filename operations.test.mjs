import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes, randomUUID } from "node:crypto";
import { chromium } from "playwright-core";

const env = {
  ...process.env,
  PORT: "5192",
  NODE_ENV: "production",
  DATA_DIR: mkdtempSync("/tmp/mo-shop-"),
};
const origin = "http://127.0.0.1:" + env.PORT;
const password = randomBytes(24).toString("hex");
const date = new Date().toLocaleDateString("sv-SE", {
  timeZone: "Asia/Kolkata",
});
const ownerEmail = "owner@example.org";
async function client(email, role) {
  let cookie = "";
  const send = async (path = "state", data, status = 200) => {
    const res = await fetch(origin + "/api/" + path, {
      method: data ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json", "x-mo": "1" },
      body: JSON.stringify(data),
    });
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    assert.equal(res.status, status, path);
    if (res.ok) return res.json();
  };
  if (email) await send("auth", { email, password, register: true });
  if (role) {
    execFileSync(process.execPath, ["server.mjs", role, email], { env });
    await send("auth", { email, password, register: false });
  }
  return send;
}
test("Store and farmer dashboards", async (t) => {
  const server = spawn(process.execPath, ["server.mjs"], {
    env,
    stdio: "inherit",
  });
  t.after(() => server.kill());
  for (let n = 0; n < 50; n++) {
    if (
      await fetch(origin + "/healthz")
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(100);
  }
  const admin = await client(ownerEmail, "promote"),
    farmer = await client("farmer@example.org"),
    staff = await client("staff@example.org", "staff");
  const items = async () =>
    (await admin()).rows.filter((r) => r.kind === "product");
  const stock = async () => (await items()).find((p) => p.category === "seed");
  const books = async () => (await admin("books")).records;
  await admin("save", {
    kind: "product",
    category: "seed",
    name: "Paddy seed",
    pack: "10 kg",
    price: 60.25,
    stock: 9,
    reorder: 4,
    reservable: "on",
  });
  await admin("save", {
    kind: "product",
    category: "machine",
    name: "Tractor",
    price: 500,
    stock: 1,
  });
  await t.test(
    "Only the shop administrator can read or write the books",
    async () => {
      for (const user of [await client(), farmer, staff]) {
        await user("books", undefined, 403);
        await user("books", { type: "overhead" }, 403);
        assert.equal(
          (await user()).rows.some((r) => r.reorder !== undefined),
          false,
        );
      }
      assert.equal((await stock()).reorder, 4);
      await admin("books?month=2026-15", undefined, 400);
      assert.equal((await fetch(origin + "/admin/")).status, 200);
    },
  );
  await t.test(
    "Purchases, expenses, stock loss, counter sales, retries and reversals",
    async () => {
      const move = async (type, qty) => ({
        type,
        key: randomUUID(),
        quantity: qty,
        date,
        product: (await stock()).id,
        revision: (await stock()).revision,
        note: "local record",
      });
      const purchase = { ...(await move("purchase", 6)), paise: 18900 };
      const [one, two] = await Promise.all([
        admin("books", purchase),
        admin("books", purchase),
      ]);
      assert.equal(one.id, two.id);
      await admin("books", { ...purchase, quantity: 23 }, 409);
      assert.equal((await stock()).stock, 15);
      await admin("books", { ...purchase, key: randomUUID() }, 409);
      const damage = await admin("books", await move("damage", 2));
      await admin("books", { type: "void", id: damage.id });
      await admin("books", { type: "void", id: damage.id }, 409);
      assert.equal((await stock()).stock, 15);
      await admin("books", { ...(await move("sale", 16)), paid: true }, 409);
      await admin("books", { ...(await move("sale", 0)), paid: true }, 400);
      const sale = await admin("books", {
        ...(await move("sale", 3)),
        paid: false,
        paise: 1,
      });
      assert.equal((await stock()).stock, 12);
      const record = (await books()).find((r) => r.id === sale.id);
      assert.equal(record.paidOn, null);
      assert.equal(record.paise, 18075);
      await admin("books", { type: "settle", id: sale.id });
      await admin("books", { type: "settle", id: sale.id }, 409);
      await admin("books", {
        type: "overhead",
        key: randomUUID(),
        paise: 35000,
        note: "Electricity",
        date,
      });
      assert.equal((await books()).length, 4);
      assert.equal(
        (await books()).filter((r) => r.type === "overhead")[0].paise,
        35000,
      );
    },
  );
  await t.test(
    "A completed pickup and rental post once with no second stock deduction",
    async () => {
      const p = await stock();
      const machine = (await items()).find((r) => r.category === "machine");
      for (const entry of [
        {
          kind: "reservation",
          product: p.id,
          quantity: 2,
          revision: p.revision,
        },
        { kind: "booking", product: machine.id, date },
      ]) {
        await farmer("save", entry);
        const { id } = (await farmer()).rows.find((r) => r.kind === entry.kind);
        await admin("decision", { id, status: "accepted" });
        assert.equal((await stock()).stock, 10);
        await staff("decision", { id, status: "fulfilled" });
        await staff("decision", { id, status: "fulfilled" }, 409);
        const [line] = (await books()).filter((r) => r.requestId === id);
        assert.equal(line.paise, entry.kind === "reservation" ? 12050 : 50000);
        assert.equal(line.paidOn, null);
        await admin("books", { id: line.id, type: "void" }, 409);
        assert.equal((await stock()).stock, 10);
      }
      const history = await admin("books?month=2020-01");
      assert.equal(history.records.length, 2);
    },
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  t.after(() => browser.close());
  const setup = async (url) => {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 940 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(7000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.route("**/api/weather?*", (r) => r.fulfill({ status: 503 }));
    await page.goto(origin + url);
    const button = (name) =>
      page.getByRole("button", { name, exact: true }).first();
    const click = (name) => button(name).click();
    const capture = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name,
      );
      if (process.env.CAPTURE)
        await page.screenshot({ path: "/tmp/p-" + name + ".jpg", quality: 90 });
    };
    await click("English");
    return { page, click, capture, errors };
  };
  await t.test(
    "Direct owner login, inventory and book filters, printable receipt and CSV",
    async () => {
      const { page, click, capture, errors } = await setup("/admin");
      await click("Sign in");
      await page.fill("[name=email]", ownerEmail);
      await page.fill("[name=password]", password);
      await click("Sign in");
      await page.locator(".bigValue").waitFor();
      await capture("admin");
      await click("Shop & updates");
      await page
        .locator("summary")
        .filter({ hasText: "Market prices" })
        .click();
      const daily = page.locator(".dailyMarket");
      await daily.locator("input").fill("Cuttack Paddy");
      const arrival_date = new Date()
        .toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
        .split("-")
        .reverse()
        .join("/");
      const link = new URL(
        await daily.locator(".googleLink").getAttribute("href"),
      );
      assert.ok(link.searchParams.get("q").includes(arrival_date));
      assert.ok(link.searchParams.get("q").includes("Cuttack Paddy"));
      await page
        .context()
        .grantPermissions(["clipboard-read", "clipboard-write"]);
      await click("Copy prompt");
      await daily.getByText("Prompt copied").waitFor();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      assert.ok(
        copied.includes(arrival_date) && copied.includes("modal_price"),
      );
      const paste = daily.locator("textarea").last();
      await paste.fill('{"records":[]}');
      await daily.locator('[role="alert"]').waitFor();
      await paste.fill(
        JSON.stringify({
          records: [
            {
              arrival_date,
              state: "Odisha",
              district: "Cuttack",
              market: "Banki",
              commodity: "Paddy",
              modal_price: "2140",
            },
          ],
        }),
      );
      await daily.locator(".dailyReview").getByText(/Banki/).waitFor();
      await page.setViewportSize({ width: 375, height: 810 });
      await capture("daily");
      await page.setViewportSize({ width: 1366, height: 940 });
      const imported = page.waitForResponse((r) =>
        r.url().endsWith("/api/import"),
      );
      await daily.locator("button").last().click();
      assert.equal((await imported).status(), 200);

      await click("Inventory");
      await page.getByRole("searchbox").fill("paddy");
      assert.equal(await page.locator(".inventoryRow").count(), 1);
      await click("Restock");
      await page.locator("dialog [name=quantity]").fill("3");
      await page.locator("dialog [name=amount]").fill("160");
      await click("Save");
      await page
        .locator(".inventoryRow")
        .getByText("In stock · 13", { exact: true })
        .waitFor();
      await click("Sales & expenses");
      await click("New sale");
      await page.fill("dialog [name=quantity]", "2");
      await click("Save");
      await page.locator("dialog").waitFor({ state: "hidden" });
      await page.locator(".bookRow").first().getByText(/120.5/).waitFor();
      await capture("book");
      await click("Receipt");
      await page
        .locator("dialog")
        .getByText(/Payment acknowledgement/)
        .waitFor();
      if (process.env.CAPTURE) await page.pdf({ path: "/tmp/shop-print.pdf" });
      await click("Cancel");
      const download = page.waitForEvent("download");
      await click("CSV");
      assert.match((await download).suggestedFilename(), /book-.*csv/);
      await page.setViewportSize({ width: 360, height: 800 });
      await capture("mobilebook");
      await click("Overview");
      await page.locator(".bigValue").waitFor();
      await capture("mobileadmin");
      await click("Inventory");
      await capture("mobileinventory");
      assert.deepEqual(errors, []);
      await page.close();
    },
  );
  await t.test(
    "Farm budget, harvest and task calendar, local export and phone layouts",
    async () => {
      const { page, click, capture, errors } = await setup("/");
      for (const width of [320, 375, 768, 1051, 1366]) {
        await page.setViewportSize({ width, height: 820 });
        for (const lang of ["1", "2", "0"]) {
          await page.locator("header select").selectOption(lang);
          await capture("home-" + width + "-" + lang);
        }
      }
      await page.setViewportSize({ width: 375, height: 820 });
      await click("My farm");
      await click("Use this device only");
      await click("Add");
      for (const [key, value] of Object.entries({
        name: "My field",
        date,
        area: "2",
        location: "Puri",
        crop: "Paddy",
        target: date,
        budget: "200",
      }))
        await page.fill("[name=" + key + "]", value);
      await click("Save");
      await page.getByText("My field", { exact: true }).first().waitFor();
      await click("+ Expense book");
      await page.fill("[name=amount]", "250");
      await page.fill("[name=name]", "Labour");
      await click("Save");
      await page.locator(".notice").waitFor();
      await click("Expense book");
      const records = page.waitForEvent("download");
      await click("CSV");
      assert.match((await records).suggestedFilename(), /expense/);
      await click("My farm");
      await page.getByText(/Over budget · ₹50/).waitFor();
      await page
        .locator(".planEvent")
        .filter({ hasText: "My field" })
        .waitFor();
      await click("Add task");
      await page.fill("[name=name]", "Check water");
      await click("Save");
      await page
        .locator(".planEvent")
        .filter({ hasText: "Check water" })
        .waitFor();
      const download = page.waitForEvent("download");
      await page
        .locator(".planEvent")
        .filter({ hasText: "Check water" })
        .getByRole("button")
        .last()
        .click();
      assert.match((await download).suggestedFilename(), /ics$/);
      await page
        .locator(".planEvent")
        .filter({ hasText: "Check water" })
        .getByRole("button")
        .first()
        .click();
      await page.locator(".done").waitFor();
      await capture("agenda");
      assert.deepEqual(errors, []);
      await page.close();
    },
  );
});
