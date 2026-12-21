import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { bodyLimit } from "hono/body-limit";
import { ZodError } from "zod";
import { weather } from "../weather-api.mjs";
import { AuthProblem, provider, settings } from "./provider.mjs";
import { validate } from "./validate.mjs";

export function cloudApp(env, request = fetch) {
  const config = settings(env);
  const app = new Hono();
  app.onError((err, c) => {
    if (err instanceof AuthProblem)
      return c.json({ reason: err.reason }, err.status);
    const status =
      err instanceof ZodError
        ? 400
        : err instanceof HTTPException
          ? err.status
          : 503;
    return c.json(
      { error: status === 503 ? "Service unavailable" : "Request failed" },
      status,
    );
  });
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    if (!["POST", "GET"].includes(c.req.method)) return c.body(null, 405);
    if (
      c.req.method === "POST" &&
      (c.req.header("x-mo") !== "1" ||
        c.req.header("sec-fetch-site") === "cross-site")
    )
      return c.body(null, 403);
    return next();
  });
  app.get("/api/weather", weather);
  app.use("*", async (c, next) => {
    if (!config) return c.json({ error: "Supabase is not configured" }, 503);
    return next();
  });
  if (!config) return app;
  const service = provider(config, request);
  app.get("/healthz", async (c) => c.json(await service.rpc("health")));
  app.get("/api/healthz", async (c) => c.json(await service.rpc("health")));
  app.post("/api/image", bodyLimit({ maxSize: 512 * 1024 }), async (c) => {
    if (c.req.header("content-type") !== "image/jpeg") return c.body(null, 415);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (
      bytes[0] !== 255 ||
      bytes[1] !== 216 ||
      bytes[2] !== 255 ||
      bytes.at(-2) !== 255 ||
      bytes.at(-1) !== 217
    )
      return c.body(null, 400);
    const user = await service.identify(c);
    await service.rate(c);
    return c.json(await service.upload(user, bytes));
  });
  app.use("/api/*", bodyLimit({ maxSize: 65536 }));
  app.get("/api/state", async (c) => {
    const state = await service.state(c);
    for (const r of state.rows)
      if (r.kind === "product" && r.photo)
        r.imageUrl =
          config.url +
          "/storage/v1/object/public/mo-products/" +
          r.photo +
          ".jpg";
    return c.json({ ...state, cloud: true });
  });
  app.get("/api/books", async (c) => {
    const month = c.req.query("month");
    if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
      return c.body(null, 400);
    return c.json(
      await service.rpc("books", await service.identify(c), {
        month: month || undefined,
      }),
    );
  });
  app.post("/api/:action", async (c) => {
    if (
      c.req.header("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json"
    )
      return c.body(null, 415);
    const body = await c.req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body))
      return c.body(null, 400);
    const op = c.req.param("action");
    if (op === "auth") return service.login(c, body);
    if (op === "resend") return service.resend(c, body);
    if (op === "recover") return service.recover(c, body);
    const user = await service.identify(c);
    if (op === "logout") return service.logout(c, user);
    if (op === "security") return service.security(c, user, body);
    if (
      !["save", "remove", "decision", "import", "transfer", "books"].includes(
        op,
      )
    )
      return c.body(null, 404);
    if (!user) return c.body(null, op === "books" ? 403 : 401);
    await service.rate(c);
    const action = op === "books" ? "book" : op;
    const input = validate(action, body);
    if (!input) return c.body(null, 400);
    return c.json(await service.rpc(action, user, input));
  });
  return app;
}
