import { chromium } from "playwright-core";
import { serveStatic } from "@hono/node-server/serve-static";
import { serve } from "@hono/node-server";
import { once } from "node:events";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID, randomBytes } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { cloudApp } from "./cloud/app.mjs";
import { settings } from "./cloud/provider.mjs";

const now = new Date().toLocaleDateString("sv-SE", {
  timeZone: "Asia/Kolkata",
});
const migration = readFileSync(
  "supabase/migrations/202612210001_mo_chasa.sql",
  "utf8",
);
const env = {
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + randomUUID(),
  SUPABASE_SECRET_KEY: "sb_secret_" + randomUUID(),
};
const pw = randomBytes(18).toString("hex");
const farm = {
  kind: "farm",
  name: "East",
  area: 5,
  crop: "Rice",
  location: "Odisha",
  date: now,
};

test("Vercel fails closed without project configuration", async () => {
  const app = cloudApp({}, () => assert.fail("No network calls expected"));
  assert.equal((await app.request("/api/state")).status, 503);
  assert.equal(
    settings({ ...env, SUPABASE_URL: "https://other.com" }),
    undefined,
  );
  assert.equal(
    settings({ ...env, SUPABASE_SECRET_KEY: env.SUPABASE_PUBLISHABLE_KEY }),
    undefined,
  );
});

test("Supabase PostgreSQL migration with isolated Auth and Storage HTTP fixtures", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;create role authenticated;create role service_role;
    create schema auth; create schema storage;
    create table auth.users(id uuid primary key,email text unique,email_confirmed_at timestamptz,encrypted_password text,phone text unique, phone_confirmed_at timestamptz);
    create table auth.sessions(id uuid primary key,user_id uuid references auth.users on delete cascade,created_at timestamptz default now());
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
  `);
  const rows = async (sql, ...args) => (await db.query(sql, args)).rows;
  await db.exec(migration);
  await db.exec(
    readFileSync("supabase/migrations/202612210003_mobile.sql", "utf8"),
  );
  const additions = readFileSync(
    "supabase/migrations/202612210002_supplies.sql",
    "utf8",
  );
  await db.exec(additions);
  await db.exec(additions);
  await t.test(
    "RLS locked down, only service role may call the gateway",
    async () => {
      assert.equal(
        (
          await rows(
            "select count(*)::int n from pg_tables where schemaname='mo_private' and rowsecurity",
          )
        )[0].n,
        8,
      );
      for (const role of ["anon", "authenticated", "service_role"]) {
        await db.exec("set role " + role);
        await assert.rejects(
          rows("select * from mo_private.records"),
          /permission denied/,
        );
        await assert.rejects(
          rows("select mo_private.set_role('a@example.org','admin')"),
          /permission denied/,
        );
        if (role !== "service_role")
          await assert.rejects(
            rows("select public.mo_api('health',null,null,'{}')"),
            /permission denied/,
          );
        else
          assert.equal(
            (
              await rows("select public.mo_api('health',null,null,'{}') as res")
            )[0].res.status,
            200,
          );
        await db.exec("reset role");
      }
    },
  );
  const tokens = new Map(),
    images = new Set();
  const reply = (o, status = 200) => Response.json(o, { status });
  let serviceError;
  const resent = [];
  async function request(url, opt) {
    try {
      const path = url.slice(env.SUPABASE_URL.length);
      const key = opt.headers.apikey;
      const token = opt.headers.Authorization?.slice(7);
      const active = tokens.get(token);
      if (path.startsWith("/storage/")) {
        assert.equal(key, env.SUPABASE_SECRET_KEY);
        images.add(path);
        return reply({ Key: path });
      }
      const body = JSON.parse(opt.body || "{}");
      if (path === "/rest/v1/rpc/mo_api") {
        assert.equal(key, env.SUPABASE_SECRET_KEY);
        const { op, uid, sid, payload } = body;
        const result = await rows(
          "select public.mo_api($1,$2,$3,$4) as res",
          op,
          uid,
          sid,
          JSON.stringify(payload),
        );
        return reply(result[0].res);
      }
      if (path.startsWith("/auth/v1/admin/users/")) {
        assert.equal(key, env.SUPABASE_SECRET_KEY);
        const uid = path.split("/").at(-1);
        if (opt.method === "DELETE")
          await rows("delete from auth.users where id=$1", uid);
        else {
          await rows(
            "update auth.users set encrypted_password=$2 where id=$1",
            uid,
            body.password,
          );
          await rows("delete from auth.sessions where user_id=$1", uid);
        }
        return reply({});
      }
      assert.equal(key, env.SUPABASE_PUBLISHABLE_KEY);
      if (path === "/auth/v1/resend") {
        if (body.phone) {
          assert.equal(body.type, "sms");
          return reply({});
        }
        assert.equal(body.type, "signup");
        resent.push(body.email);
        return new Response("", { status: 200 });
      }
      if (path === "/auth/v1/signup") {
        await rows(
          "insert into auth.users values($1,$2,null,$3,$4,null)",
          randomUUID(),
          body.email,
          body.password,
          body.phone?.slice(1) ?? null,
        );
        return reply({ email: body.email });
      }
      if (
        path === "/auth/v1/token?grant_type=password" ||
        path === "/auth/v1/verify"
      ) {
        if (path.endsWith("/verify")) {
          if (body.type !== "sms" || body.token !== "123456")
            return reply({ error_code: "otp_expired" }, 400);
          await rows(
            "update auth.users set phone_confirmed_at=now() where phone=$1",
            body.phone.slice(1),
          );
        }
        const [user] = await rows(
          "select id,email,email_confirmed_at,phone,phone_confirmed_at from auth.users where (email=$1 or phone=$3) and (encrypted_password=$2 or $4)",
          body.email,
          body.password,
          body.phone?.slice(1) ?? null,
          path.endsWith("/verify"),
        );
        if (!user) return reply({}, 400);
        if (user.phone && !user.phone_confirmed_at)
          return reply({ error_code: "phone_not_confirmed" }, 400);
        if (!user.email_confirmed_at && !user.phone_confirmed_at)
          return reply({ error_code: "email_not_confirmed" }, 400);
        const sid = randomUUID();
        await rows(
          "insert into auth.sessions(id,user_id) values($1,$2)",
          sid,
          user.id,
        );
        const access =
          "test." +
          Buffer.from(
            JSON.stringify({ sub: user.id, session_id: sid }),
          ).toString("base64url") +
          ".fixture";
        tokens.set(access, { user, sid });
        return reply({ access_token: access, user, refresh_token: access });
      }
      if (path === "/auth/v1/token?grant_type=refresh_token") {
        const access = body.refresh_token;
        const session = tokens.get(access);
        if (!session) return reply({}, 400);
        return reply({
          access_token: access,
          user: session.user,
          refresh_token: access,
        });
      }
      if (!active) return reply({}, 401);
      if (path === "/auth/v1/user") {
        if (body.password)
          await rows(
            "update auth.users set encrypted_password=$2 where id=$1",
            active.user.id,
            body.password,
          );
        return reply(active.user);
      }
      if (path.startsWith("/auth/v1/logout")) {
        const scope = path.split("=")[1];
        for (const [tk, s] of tokens) {
          if (
            s.user.id === active.user.id &&
            (scope === "global" || (scope === "local") === (tk === token))
          ) {
            tokens.delete(tk);
            await rows("delete from auth.sessions where id=$1", s.sid);
          }
        }
        return new Response("", { status: 200 });
      }
      assert.fail(path);
    } catch (e) {
      serviceError = e;
      throw e;
    }
  }
  const app = cloudApp(env, request);
  app.get("/admin", serveStatic({ path: "./dist/index.html" }));
  app.use("*", serveStatic({ root: "./dist" }));

  function client() {
    const jar = new Map();
    async function send(path = "state", body, status = 200, overrides = {}) {
      const file = body instanceof Uint8Array;
      const response = await app.request("/api/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          "content-type": file ? "image/jpeg" : "application/json",
          "x-mo": "1",
          cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
          ...overrides,
        },
        body: file ? body : JSON.stringify(body),
      });
      if (serviceError) throw serviceError;
      for (const raw of response.headers.getSetCookie()) {
        assert.match(raw, /HttpOnly/);
        assert.match(raw, /Secure/);
        const [key, value] = raw.split(";")[0].split("=");
        jar.set(key, value);
      }
      assert.equal(
        response.status,
        status,
        path + " " + JSON.stringify(body?.kind),
      );
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      if (response.ok) return response.json();
    }
    send.jar = jar;
    return send;
  }
  const admin = client(),
    farmer = client(),
    other = client(),
    staff = client(),
    guest = client();
  const login = (email, register = false) => ({
    email,
    password: pw,
    register,
  });
  const register = async (send, email, role) => {
    assert.equal(
      (await send("auth", login(email, true), 202)).confirmation,
      true,
    );
    await send("auth", login(email), 412);
    await rows(
      "update auth.users set email_confirmed_at=now() where email=$1",
      email,
    );
    if (role) await rows("select mo_private.set_role($1,$2)", email, role);
    await send("auth", login(email));
    assert.equal((await send()).user.role, role || "farmer");
  };
  const customer = "farm@example.org";
  await t.test(
    "Email confirmation, session cookies, role assignment and request validation",
    async () => {
      assert.deepEqual(await guest("healthz"), { status: "ok" });
      const initial = await guest();
      assert.equal(initial.rows.length, 24);
      assert.ok(
        initial.rows.every((p) => p.availability === "ask" && !p.price),
      );
      await guest("save", farm, 403, { "x-mo": "0" });
      await guest("save", farm, 403, { "sec-fetch-site": "cross-site" });
      await guest("save", farm, 401);
      await register(admin, "owner@example.org", "admin");
      await register(farmer, customer);
      await register(other, "other@example.org");
      await register(staff, "staff@example.org", "staff");
      assert.equal((await guest()).shopConfigured, true);
      farmer.jar.delete("__Host-mo-access");
      assert.equal((await farmer()).user.email, customer);
      await farmer("save", { kind: "task", name: "x".repeat(70000) }, 413);
      await farmer("save", { ...farm, area: -1 }, 400);
      await farmer("save", { kind: "__proto__" }, 400);
    },
  );
  const ofKind = async (send, k) =>
    (await send()).rows.filter((r) => r.kind === k);
  await t.test(
    "Private plots, transfer rollback, idempotency and reports",
    async () => {
      await farmer("save", {
        ...farm,
        role: "admin",
        owner: "other@example.org",
      });
      const [plot] = await ofKind(farmer, "farm");
      assert.ok(!plot.role && !plot.owner);
      for (const send of [admin, guest, staff, other])
        assert.equal((await ofKind(send, "farm")).length, 0);
      const task = {
        kind: "task",
        name: "Irrigate",
        fieldId: plot.id,
        date: now,
      };
      await other("save", task, 403);
      await other("save", { ...farm, id: plot.id }, 403);
      await other("remove", { id: plot.id }, 403);
      await farmer("save", task);
      await farmer("remove", { id: plot.id }, 409);
      const deviceId = randomUUID();
      const transfer = {
        deviceId,
        rows: [
          { ...task, id: 7, fieldId: 6 },
          { ...farm, id: 5 },
        ],
      };
      await farmer("transfer", transfer, 409);
      assert.equal((await ofKind(farmer, "farm")).length, 1);
      transfer.rows[0].fieldId = 5;
      assert.equal((await farmer("transfer", transfer)).added, 2);
      assert.equal((await farmer("transfer", transfer)).added, 0);
      const list = {
        kind: "weather",
        reports: [
          {
            name: "Rain",
            date: now,
            source: "Observed",
            location: "Odisha",
            rain: 55,
          },
        ],
      };
      await farmer("import", list, 403);
      assert.equal((await admin("import", list)).added, 1);
      assert.equal((await admin("import", list)).added, 0);
    },
  );
  const getProduct = async () =>
    (await ofKind(admin, "product")).find((p) => p.name === "Farm seed");
  await t.test(
    "Cloud catalogue, admin photos, reservation capacity and ledger",
    async () => {
      const jpeg = new Uint8Array([255, 216, 255, 240, 255, 217]);
      await farmer("image", jpeg, 403);
      await admin("image", jpeg.slice(2), 400);
      const { photo } = await admin("image", jpeg);
      assert.ok(images.has("/storage/v1/object/mo-products/" + photo + ".jpg"));
      const item = {
        kind: "product",
        name: "Farm seed",
        pack: "kg",
        category: "seed",
        price: 20.25,
        stock: 2,
        reservable: "on",
        reorder: 3,
        photo,
      };
      await farmer("save", item, 403);
      await admin("save", item);
      const product = await getProduct();
      assert.equal(product.revision, 1);
      const listed = (await ofKind(guest, "product")).find(
        (p) => p.id === product.id,
      );
      assert.equal(listed.reorder, undefined);
      assert.equal(
        listed.imageUrl,
        env.SUPABASE_URL +
          "/storage/v1/object/public/mo-products/" +
          photo +
          ".jpg",
      );
      for (const send of [guest, farmer, staff])
        await send("books", undefined, 403);
      await staff(
        "books",
        {
          type: "overhead",
          key: randomUUID(),
          date: now,
          paise: 200,
          note: "cost",
        },
        403,
      );
      const reservation = {
        kind: "reservation",
        product: product.id,
        quantity: 2,
        revision: 1,
        status: "fulfilled",
        price: 1,
      };
      await farmer("save", reservation);
      await other("save", reservation);
      const [hold] = await ofKind(farmer, "reservation");
      const [second] = await ofKind(other, "reservation");
      assert.equal(hold.price, 20.25);
      assert.equal(hold.status, undefined);
      const accept = { id: hold.id, status: "accepted" };
      await farmer("decision", accept, 403);
      await other("decision", { id: hold.id, status: "cancelled" }, 403);
      await admin("remove", { id: product.id }, 409);
      await admin("decision", accept);
      await admin("decision", { ...accept, id: second.id }, 409);
      await farmer(
        "security",
        { action: "delete", password: pw, confirmEmail: customer },
        409,
      );
      assert.equal((await getProduct()).stock, 0);
      await admin("save", product, 409);
      await staff("decision", { ...accept, status: "fulfilled" });
      await staff("decision", { ...accept, status: "fulfilled" }, 409);
      const [posted] = (await admin("books")).records;
      assert.equal(posted.requestId, hold.id);
      assert.equal(posted.paise, 4050);
      assert.equal(posted.paidOn, null);
      await admin("books", { type: "settle", id: posted.id });
      await admin("books", { type: "void", id: posted.id }, 409);
      assert.equal((await getProduct()).stock, 0);
      const order = {
        type: "purchase",
        key: randomUUID(),
        date: now,
        product: product.id,
        revision: 2,
        quantity: 5,
        paise: 7000,
      };
      const purchase = await admin("books", order);
      assert.deepEqual(await admin("books", order), purchase);
      await admin("books", { ...order, quantity: 8 }, 409);
      await admin("books", {
        ...order,
        key: randomUUID(),
        type: "sale",
        paid: true,
        revision: 3,
        quantity: 2,
      });
      await admin("books", {
        ...order,
        key: randomUUID(),
        type: "damage",
        quantity: 1,
        note: "damaged",
        revision: 4,
      });
      const [sale] = (await admin("books")).records.filter(
        (b) => !b.requestId && b.type === "sale",
      );
      assert.equal(sale.paise, 4050);
      assert.equal((await getProduct()).stock, 2);
      await admin("books", { type: "void", id: sale.id });
      assert.equal((await getProduct()).stock, 4);
      await admin("books", {
        type: "overhead",
        note: "Rent",
        key: randomUUID(),
        date: now,
        paise: 12000,
      });
      await admin("decision", { ...accept, id: second.id });
      await rows(
        "update mo_private.records set data=data||'{\"expires\":1}'::jsonb where id=$1",
        second.id,
      );
      assert.equal((await getProduct()).stock, 4);
      assert.equal(
        (await ofKind(other, "reservation"))[0].status,
        "holdExpired",
      );
      const book = await admin("books?month=" + now.slice(0, 7));
      assert.equal(book.records.length, 5);
      assert.equal((await admin()).movements[0].reason, "holdExpired");
    },
  );
  await t.test(
    "Enquiry replies, rental availability, cancellation and completion",
    async () => {
      let [machine] = (await ofKind(admin, "product")).filter(
        (p) => p.category === "machine",
      );
      const product = machine.id;
      await farmer("save", { kind: "enquiry", product, notes: "Can I book?" });
      const [q] = await ofKind(staff, "enquiry");
      await staff("decision", { id: q.id, status: "accepted" }, 400);
      await staff("decision", {
        id: q.id,
        status: "accepted",
        reply: "Tomorrow",
      });
      assert.equal((await ofKind(farmer, "enquiry"))[0].reply, "Tomorrow");
      assert.equal((await ofKind(other, "enquiry")).length, 0);
      for (const send of [farmer, other])
        await send("save", { kind: "booking", product, date: now });
      const [a] = await ofKind(farmer, "booking"),
        [b] = await ofKind(other, "booking");
      await staff("decision", { id: a.id, status: "accepted" }, 409);
      await admin("save", { ...machine, stock: 1, price: 500 });
      await staff("decision", { id: a.id, status: "accepted" });
      await staff("decision", { id: b.id, status: "accepted" }, 409);
      await farmer("decision", { id: a.id, status: "cancelled" });
      await staff("decision", { id: b.id, status: "accepted" });
      await staff("decision", { id: b.id, status: "fulfilled" });
      assert.equal((await admin("books")).records[0].paise, 50000);
    },
  );
  await t.test(
    "Mobile cloud login, session reload and public product photo upload",
    async (t) => {
      const server = serve({
        fetch: app.fetch,
        hostname: "127.0.0.1",
        port: 0,
      });
      t.after(() => server.close());
      await once(server, "listening");
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
        args: ["--no-sandbox"],
      });
      t.after(() => browser.close());
      const page = await browser.newPage({
        viewport: { width: 375, height: 810 },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(6000);
      await page.route("https://test.supabase.co/**", (r) =>
        r.fulfill({ path: "public/small.png" }),
      );
      await page.route("**/api/weather?*", (r) => r.fulfill({ status: 503 }));
      const origin = "http://127.0.0.1:" + server.address().port;
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).first().click();
      const fill = (k, v) => page.fill("[name=" + k + "]", v);
      const signup = await browser.newPage({ serviceWorkers: "block" });
      signup.setDefaultTimeout(6000);
      await signup.route("**/api/weather?*", (r) => r.fulfill({ status: 503 }));
      await signup.goto(origin);
      const press = (name) =>
        signup.getByRole("button", { name, exact: true }).first().click();
      await press("English");
      await press("Account");
      await press("Create account");
      const email = "new@example.org";
      await signup.fill("[name=email]", email);
      await signup.fill("[name=password]", "082156");
      await press("Create account");
      await press("Resend confirmation email");
      await signup
        .getByText(/check your inbox and spam folder for the new link/i)
        .waitFor();
      assert.deepEqual(resent, [email]);
      await rows(
        "update auth.users set email_confirmed_at=now() where email=$1",
        email,
      );
      await signup.fill("[name=password]", "082156");
      await press("Sign in");
      await signup.getByText(email, { exact: true }).waitFor();
      await press("Sign out");
      await signup.locator(".hero").waitFor();
      await press("Account");
      await press("Create account");
      await signup.fill("[name=email]", "87654 32109");
      await signup.fill("[name=password]", "518740");
      await press("Create account");
      await press("Resend SMS");
      await signup.fill("[name=smsCode]", "123456");
      await press("Verify mobile");
      await signup.getByText("+918765432109", { exact: true }).waitFor();
      await signup.close();
      await page.goto(origin + "/admin#access_token=throwaway&type=signup");
      await click("English");
      assert.ok(!page.url().includes("access_token"));
      await fill("email", "owner@example.org");
      await fill("password", pw);
      await click("Sign in");
      await page.locator(".bigValue").waitFor();
      await page.reload();
      await page.locator(".bigValue").waitFor();
      await click("Inventory");
      await click("Add");
      await page.setInputFiles("[name=productPhoto]", "public/small.png");
      await fill("name", "Fresh product");
      await fill("price", "150");
      await fill("stock", "9");
      await fill("pack", "bag");
      await click("Save");
      await page
        .locator(".inventoryRow")
        .filter({ hasText: "Fresh product" })
        .locator("img")
        .waitFor();
      const uploaded = (await ofKind(guest, "product")).find(
        (r) => r.name === "Fresh product",
      );
      assert.ok(
        images.has("/storage/v1/object/mo-products/" + uploaded.photo + ".jpg"),
      );
      assert.equal(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        true,
      );
      await page.close();
    },
  );
  await t.test(
    "Single shop, stock-linked sprayer sales and spare parts",
    async () => {
      await assert.rejects(
        rows("select mo_private.set_role($1,$2)", customer, "admin"),
        /duplicate key/,
      );
      for (const category of ["equipment", "partSale"]) {
        const product = (await ofKind(admin, "product")).find(
          (r) => r.category === category,
        );
        assert.ok(product && product.image >= 36);
        await admin("save", {
          ...product,
          price: 350,
          stock: 3,
          reservable: "on",
        });
        await farmer(
          "save",
          { kind: "booking", product: product.id, date: now },
          409,
        );
        await farmer("save", {
          kind: "reservation",
          product: product.id,
          quantity: 1,
          revision: 1,
        });
        const { id } = (await ofKind(farmer, "reservation")).find(
          (r) => r.product === product.id,
        );
        await admin("decision", { id, status: "accepted" });
        await admin("decision", { id, status: "fulfilled" });
        const line = (await admin("books")).records.find(
          (b) => b.requestId === id,
        );
        assert.equal(line.type, "sale");
        assert.equal(line.paise, 35000);
        assert.equal(
          (await ofKind(guest, "product")).find((r) => r.id === product.id)
            .stock,
          2,
        );
      }
    },
  );
  await t.test(
    "Recovery, revocation, change password and deletion",
    async () => {
      const device = client();
      await device("auth", login(customer));
      await farmer("security", { action: "revoke", password: pw });
      assert.equal((await device()).user, null);
      const { code } = await farmer("security", {
        action: "code",
        password: pw,
      });
      const newPw = "047981";
      const input = { code, email: customer, password: newPw };
      await guest("recover", input);
      await guest("recover", input, 401);
      // GoTrue can still recognize this JWT after the database session was revoked.
      assert.equal((await farmer()).user, null);
      assert.ok(
        !farmer.jar.get("__Host-mo-access") &&
          !farmer.jar.get("__Host-mo-refresh"),
      );
      await farmer("api", {}, 404);
      await farmer("logout", {});
      await farmer("auth", { ...login(customer), password: newPw });
      await farmer("security", {
        action: "change",
        password: newPw,
        replacement: pw,
      });
      await farmer("auth", login(customer));
      await farmer("security", {
        action: "delete",
        password: pw,
        confirmEmail: customer,
      });
      assert.equal((await farmer()).user, null);
      assert.equal(
        (
          await rows(
            "select 1 from mo_private.records where kind in ('farm','task')",
          )
        ).length,
        0,
      );
      await admin(
        "security",
        { action: "delete", password: pw, confirmEmail: "owner@example.org" },
        403,
      );
      await admin("logout", {});
      assert.equal((await admin()).user, null);
    },
  );

  await t.test(
    "Indian mobile registration, SMS, password, recovery and deletion",
    async () => {
      const send = client(),
        email = "+919876543210";
      await send("auth", login("1111111111", true), 400);
      assert.equal(
        (await send("auth", login("98765 43210", true), 202)).sms,
        true,
      );
      await send("auth", login(email), 412);
      await send("resend", { email });
      await send("auth", { email, smsCode: "123457" }, 400);
      await send("auth", { email, smsCode: "123456" });
      assert.equal((await send()).user.email, email);
      await send("logout", {});
      await send("auth", login("९८७६५४३२१०"));
      const { code } = await send("security", { action: "code", password: pw });
      await send("recover", { email, code, password: "614890" });
      await send("auth", { ...login(email), password: "614890" });
      await send("security", {
        action: "delete",
        confirmEmail: email,
        password: "614890",
      });
    },
  );
  await t.test(
    "Shop recovery targets only the confirmed admin and accepts a six-digit replacement once",
    async () => {
      const sql = readFileSync(
        "supabase/maintenance/shop-recovery.sql",
        "utf8",
      );
      const [first] = await rows(sql);
      const [{ email, one_time_recovery_code: code }] = await rows(sql);
      assert.equal(email, "owner@example.org");
      const replacement = "082631";
      const reset = { email, code, password: replacement };
      await guest(
        "recover",
        { ...reset, code: first.one_time_recovery_code },
        401,
      );
      await guest("recover", { ...reset, password: "12345" }, 400);
      await guest("recover", reset);
      await guest("recover", reset, 401);
      await admin("auth", login(email), 401);
      await admin("auth", { ...login(email), password: replacement });
      assert.equal((await admin()).user.role, "admin");
      await admin("security", {
        action: "change",
        password: replacement,
        replacement: "123456",
      });
      await admin("auth", { ...login(email), password: "123456" });
      assert.equal((await admin()).user.role, "admin");
    },
  );
});

test("Cloud Auth explains provider restrictions without disclosing upstream error details", async () => {
  for (const [code, status, reason] of [
    ["weak_password", 422, "passwordRejected"],
    ["signup_disabled", 403, "authDisabled"],
    ["email_address_not_authorized", 422, "mailUnavailable"],
    ["over_email_send_rate_limit", 429, "mailLimit"],
  ]) {
    const app = cloudApp(env, async (url) =>
      url.endsWith("/mo_api")
        ? Response.json({ status: 200, value: true })
        : Response.json(
            { error_code: code, msg: "private diagnostic" },
            { status },
          ),
    );
    const res = await app.request("/api/auth", {
      method: "POST",
      headers: { "x-mo": "1", "content-type": "application/json" },
      body: JSON.stringify({
        email: "test@example.org",
        password: "036521",
        register: true,
      }),
    });
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { reason });
  }
});
