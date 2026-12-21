import { HTTPException } from "hono/http-exception";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { z } from "zod";
import { randomBytes, createHash } from "node:crypto";
import { email, form, password } from "../schemas.mjs";

export function settings(env) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = env;
  const url = SUPABASE_URL?.trim().replace(/\/$/, "");
  const publishable = SUPABASE_PUBLISHABLE_KEY?.trim();
  const secret = SUPABASE_SECRET_KEY?.trim();
  if (
    !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url || "") ||
    !publishable?.startsWith("sb_publishable_") ||
    !secret?.startsWith("sb_secret_")
  )
    return;
  return { url, publishable, secret };
}
const hash = (value) => createHash("sha256").update(value).digest("hex");
const options = { path: "/", httpOnly: true, sameSite: "Lax", secure: true };
const accessCookie = "__Host-mo-access",
  refreshCookie = "__Host-mo-refresh";
function clear(c) {
  deleteCookie(c, accessCookie, options);
  deleteCookie(c, refreshCookie, options);
}
function cookies(c, tokens) {
  if (!tokens?.access_token || !tokens.refresh_token)
    throw new HTTPException(503);
  setCookie(c, accessCookie, tokens.access_token, {
    ...options,
    maxAge: tokens.expires_in || 3600,
  });
  setCookie(c, refreshCookie, tokens.refresh_token, {
    ...options,
    maxAge: 86400 * 7,
  });
}

// Only this server adapter sees project keys and Auth tokens. Never log error bodies.
export function provider({ url, publishable, secret }, request) {
  const call = async (
    path,
    { admin = false, token, body, method = "POST", file, invalid = 400 } = {},
  ) => {
    const headers = { apikey: admin ? secret : publishable };
    if (token) headers.Authorization = "Bearer " + token;
    if (file) headers["content-type"] = "image/jpeg";
    else if (body) headers["content-type"] = "application/json";
    const response = await request(url + path, {
      method,
      headers,
      body: file || JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!response.ok) {
      if (response.status === 429) throw new HTTPException(429);
      if (
        response.status >= 500 ||
        (response.status === 404 && !path.startsWith("/auth/"))
      )
        throw new HTTPException(503);
      const err = await response.json().catch(() => ({}));
      if (err.error_code === "email_not_confirmed")
        throw new HTTPException(412);
      if (err.error_code === "user_already_exists")
        throw new HTTPException(409);
      if (
        err.error_code === "weak_password" ||
        err.error_code === "same_password"
      )
        throw new HTTPException(400);
      throw new HTTPException(invalid);
    }
    return response.status === 204 ? null : response.json();
  };
  const auth = (path, opts) => call("/auth/v1/" + path, opts);
  async function rpc(op, identity = null, payload = {}) {
    const result = await call("/rest/v1/rpc/mo_api", {
      admin: true,
      invalid: 503,
      body: {
        op,
        uid: identity?.uid ?? null,
        sid: identity?.sid ?? null,
        payload,
      },
    });
    if (!result || !Number.isInteger(result.status))
      throw new HTTPException(503);
    if (result.status !== 200) throw new HTTPException(result.status);
    return result.value;
  }
  async function identify(c) {
    const refresh = getCookie(c, refreshCookie);
    let access = getCookie(c, accessCookie);
    let user;
    if (access) {
      try {
        user = await auth("user", {
          method: "GET",
          token: access,
          invalid: 401,
        });
      } catch (e) {
        if (e.status !== 401) throw e;
      }
    }
    if (!user && refresh) {
      try {
        const session = await auth("token?grant_type=refresh_token", {
          body: { refresh_token: refresh },
          invalid: 401,
        });
        cookies(c, session);
        user = session.user;
        access = session.access_token;
      } catch (e) {
        if (e.status !== 401) throw e;
      }
    }
    if (!user || !user.email_confirmed_at) {
      if (refresh || access) clear(c);
      return null;
    }
    // The token above has been verified by GoTrue. SQL additionally checks
    // auth.sessions to reject revoked access tokens before their JWT expiry.
    const claims = JSON.parse(Buffer.from(access.split(".")[1], "base64url"));
    if (
      claims.sub !== user.id ||
      !z.uuid().safeParse(claims.session_id).success
    )
      throw new HTTPException(401);
    return { uid: user.id, sid: claims.session_id, email: user.email, access };
  }
  async function rate(c, addr) {
    const client =
      c.req.header("x-vercel-forwarded-for")?.split(",")[0].trim() || "local";
    await rpc("limit", null, {
      ip: hash(client),
      email: addr ? hash(addr) : null,
    });
  }
  const signIn = (addr, pw, invalid = 401) =>
    auth("token?grant_type=password", {
      body: { email: addr, password: pw },
      invalid,
    });
  async function login(c, input) {
    const { email: addr, password: pw, register } = form.parse(input);
    await rate(c, addr);
    if (register) password.parse(pw);
    const result = register
      ? await auth("signup", { body: { email: addr, password: pw } })
      : await signIn(addr, pw);
    if (register && !result.access_token)
      return c.json({ confirmation: true }, 202);
    if (!result.user?.email_confirmed_at) throw new HTTPException(412);
    cookies(c, result);
    return c.json({ email: result.user.email });
  }
  async function logout(c, user) {
    if (user) await auth("logout?scope=local", { token: user.access });
    clear(c);
    return c.json(true);
  }
  async function recover(c, input) {
    const addr = email.parse(input.email);
    const code = z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-f0-9]{32}$/)
      .parse(input.code);
    const pw = password.parse(input.password);
    await rate(c, addr);
    const userId = await rpc("recover", null, {
      email: addr,
      code: hash(code),
    });
    await auth("admin/users/" + userId, {
      admin: true,
      method: "PUT",
      body: { password: pw },
      invalid: 400,
    });
    clear(c);
    return c.json(true);
  }
  async function security(c, user, input) {
    if (!user) throw new HTTPException(401);
    const { action, password: pw, replacement, confirmEmail } = input;
    await rate(c, user.email);
    const fresh = await signIn(
      user.email,
      z.string().min(1).max(128).parse(pw),
      403,
    );
    if (fresh.user?.id !== user.uid) throw new HTTPException(403);
    const token = fresh.access_token;
    try {
      if (action === "change") {
        await rpc("account", user);
        await auth("user", {
          token,
          method: "PUT",
          body: { password: password.parse(replacement) },
        });
        await auth("logout?scope=global", { token });
        clear(c);
        return c.json(true);
      }
      if (action === "delete") {
        if (confirmEmail !== user.email) throw new HTTPException(403);
        await rpc("deleteCheck", user);
        await auth("admin/users/" + user.uid, {
          method: "DELETE",
          admin: true,
          invalid: 409,
        });
        clear(c);
        return c.json(true);
      }
      if (action === "code") {
        const code = randomBytes(16).toString("hex");
        await rpc("code", user, { code: hash(code) });
        return c.json({ code });
      }
      if (action === "revoke") {
        await rpc("account", user);
        await auth("logout?scope=others", { token: user.access });
        return c.json(true);
      }
      throw new HTTPException(400);
    } finally {
      // The extra session used for password verification must never become a browser session.
      await auth("logout?scope=local", { token }).catch(() => {});
    }
  }
  async function upload(user, bytes) {
    await rpc("image", user);
    const id = crypto.randomUUID();
    await call("/storage/v1/object/mo-products/" + id + ".jpg", {
      admin: true,
      file: bytes,
      invalid: 503,
    });
    return { photo: id };
  }
  return { rpc, identify, rate, login, logout, security, recover, upload };
}
