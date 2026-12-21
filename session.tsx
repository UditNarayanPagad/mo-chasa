import { accountId } from "./mobile.mjs";
import { credential, isPin, PinError } from "./device-pin";
import { useState } from "react";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { labels } from "./labels";

const storageKey = "mo.tab";
let tab = "";
try {
  tab = sessionStorage.getItem(storageKey) || "";
} catch {}
function remember(token: string) {
  tab = token;
  try {
    if (token) sessionStorage.setItem(storageKey, token);
    else sessionStorage.removeItem(storageKey);
  } catch {}
}
export function tabSession() {
  return !!tab;
}
export class ApiError extends Error {
  constructor(
    public status: number,
    public reason?: string,
  ) {
    super(String(status));
  }
}
export async function api(path: string, data?: object) {
  const headers: Record<string, string> = {
    "x-mo": "1",
    "x-mo-client": "browser",
  };
  if (tab) headers["x-mo-session"] = tab;
  if (data) headers["content-type"] = "application/json";
  const res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    body: data ? JSON.stringify(data) : undefined,
    headers,
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    throw new ApiError(res.status, detail?.reason);
  }
  if (!res.headers.get("content-type")?.includes("application/json"))
    throw new ApiError(502);
  const result = await res.json();
  if (
    path === "logout" ||
    path === "recover" ||
    (path === "security" &&
      ["change", "delete"].includes((data as { action: string }).action))
  )
    remember("");
  return result;
}
export async function signIn(body: object) {
  const auth = await api("auth", body);
  if (auth.sms) throw new ApiError(412, "verifyMobile");
  if (auth.confirmation) throw new ApiError(412);
  remember("");
  let current = await api("state");
  if (!current.user && auth.ticket) {
    const session = await api("tab", { ticket: auth.ticket });
    remember(session.token);
    current = await api("state");
  }
  if (!current.user || current.user.email !== auth.email)
    throw new ApiError(428);
  return current;
}
export function problem(e: unknown, path: string) {
  if (e instanceof PinError) return e.message;
  if (!(e instanceof ApiError)) return "networkError";
  if (
    e.reason &&
    [
      "mailLimit",
      "mailUnavailable",
      "verifyMobile",
      "badSms",
      "smsUnavailable",
      "authDisabled",
      "passwordRejected",
    ].includes(e.reason)
  )
    return e.reason;
  if (e.status === 412) return "confirmAccount";
  if (e.status === 503) return "serviceDown";
  if (e.status === 415) return "photoLimit";
  if (e.status === 413) return "tooLarge";
  if (e.status === 429) return "slowDown";
  if (e.status === 428) return "cookieError";
  if (e.status === 502) return "networkError";
  if (e.status === 409) return path === "auth" ? "duplicate" : "conflict";
  if (e.status === 401)
    return path === "auth"
      ? "badLogin"
      : path === "recover"
        ? "badCode"
        : "expired";
  if (e.status === 403) return path === "security" ? "badLogin" : "forbidden";
  if (e.status === 400)
    return path === "auth"
      ? "credentialRules"
      : path === "recover"
        ? "badCode"
        : "badForm";
  return "error";
}
type T = (s: string) => string;
function Password({
  name = "password",
  t,
  fresh = false,
}: {
  name?: string;
  t: T;
  fresh?: boolean;
}) {
  const [show, change] = useState(false);
  return (
    <div className="pass">
      <label>
        {t(fresh ? "newPass" : "currentPass")}
        <input
          name={name}
          autoComplete={fresh ? "new-password" : "current-password"}
          autoCapitalize="off"
          spellCheck={false}
          minLength={fresh ? 4 : 1}
          maxLength={128}
          required
          type={show ? "text" : "password"}
        />
      </label>
      <button
        type="button"
        aria-pressed={show}
        aria-label={t(show ? "hide" : "reveal")}
        onClick={() => change(!show)}
      >
        {show ? <EyeOff /> : <Eye />}
      </button>
    </div>
  );
}
export function AuthForm({
  mode,
  change,
  submit,
  error,
  t,
  busy,
  cancel,
  useDevice,
}: {
  mode: string;
  change: (mode: string) => void;
  submit: (path: string, data: object) => void;
  error: string;
  t: T;
  busy: boolean;
  cancel: () => void;
  useDevice?: () => void;
}) {
  const [email, setEmail] = useState("");
  const [invalid, warn] = useState("");
  const [preparing, prepare] = useState(false);
  return (
    <form
      className="auth"
      onSubmit={async (e) => {
        e.preventDefault();
        const values = Object.fromEntries(new FormData(e.currentTarget));
        const id = accountId(email);
        if (!id.includes("@") && !/^\+91[6-9]\d{9}$/.test(id))
          return warn("badMobile");
        values.email = id;
        if (mode === "sms") return submit("auth", values);
        const raw = String(values.password);
        if (mode !== "login" && raw.trim().length < 6 && !isPin(raw))
          return warn("credentialRules");
        prepare(true);
        try {
          values.password = await credential(
            String(values.email),
            raw,
            mode !== "login",
          );
          if (mode === "recover") submit("recover", values);
          else submit("auth", { ...values, register: mode === "register" });
        } catch (e) {
          warn(problem(e, "auth"));
        } finally {
          prepare(false);
        }
      }}
    >
      <LockKeyhole color="#176b3a" size={30} />
      <h2>{t(mode)}</h2>
      <p>
        {t(
          mode === "sms"
            ? "smsHint"
            : mode === "register"
              ? "registerHint"
              : mode === "recover"
                ? "recoveryHint"
                : "loginHint",
        )}
      </p>
      <label>
        {t("contactId")}
        <input
          name="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="text"
          readOnly={mode === "sms"}
          autoComplete="username"
          maxLength={200}
          required
          autoFocus
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      {mode === "recover" && (
        <label>
          {t("recoveryKey")}
          <input
            name="code"
            required
            autoComplete="one-time-code"
            maxLength={40}
          />
        </label>
      )}
      {mode === "sms" ? (
        <>
          <label>
            {t("smsCode")}
            <input
              name="smsCode"
              required
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{4,10}"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => submit("resend", { email })}
          >
            {t("resendSms")}
          </button>
        </>
      ) : (
        <>
          <Password key={mode} t={t} fresh={mode !== "login"} />
          <small>{t("credentialRules")}</small>
          {mode !== "login" && <p className="pinNote">{t("pinNote")}</p>}
        </>
      )}
      {(invalid || error) && (
        <p role={error === "confirmationSent" ? "status" : "alert"}>
          {t(invalid || error)}
        </p>
      )}
      {mode === "login" &&
        [
          "confirmAccount",
          "confirmationFailed",
          "confirmationSent",
          "mailLimit",
        ].includes(error) && (
          <button
            type="button"
            disabled={busy || preparing}
            onClick={(e) => {
              const input = e.currentTarget.form?.elements.namedItem(
                "email",
              ) as HTMLInputElement;
              if (input.reportValidity()) submit("resend", { email });
            }}
          >
            {t("resendConfirmation")}
          </button>
        )}
      <button
        className="solid"
        onClick={() => warn("")}
        disabled={busy || preparing}
      >
        {t(busy ? "working" : mode)}
      </button>
      <div className="filters">
        {["login", "register", "recover"]
          .filter((k) => k !== mode)
          .map((k) => (
            <button
              key={k}
              type="button"
              disabled={busy}
              onClick={() => {
                warn("");
                change(k);
              }}
            >
              {t(k)}
            </button>
          ))}
        {useDevice && (
          <button disabled={busy} type="button" onClick={useDevice}>
            {t("local")}
          </button>
        )}
        <button type="button" disabled={busy} onClick={cancel}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
export function Security({
  t,
  reset,
  deleted,
  deletable,
  email,
}: {
  t: T;
  reset: () => void;
  deleted: () => void;
  deletable: boolean;
  email: string;
}) {
  const [code, show] = useState(""),
    [msg, set] = useState(""),
    [busy, lock] = useState(false);
  const [action, choose] = useState("code");
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) show("");
      }}
    >
      <summary>{t("security")}</summary>
      <form
        key={action}
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const body = Object.fromEntries(new FormData(form));
          if (action === "delete")
            body.confirmEmail = accountId(String(body.confirmEmail));
          if (
            action === "delete" &&
            (body.confirmEmail !== email || !confirm(t("deleteConfirm")))
          )
            return set("verifyEmail");
          lock(true);
          show("");
          set("");
          try {
            body.password = await credential(email, String(body.password));
            if (action === "change") {
              const next = String(body.replacement);
              if (next.trim().length < 6 && (!isPin(next) || !deletable))
                return set(deletable ? "credentialRules" : "strongPass");
              body.replacement = await credential(email, next, true);
            }
            const reply = await api("security", { ...body, action });
            form.reset();
            if (action === "delete") return deleted();
            if (action === "change") return reset();
            if (reply.code) show(reply.code);
            else set("revoked");
          } catch (e) {
            set(
              action === "delete" && e instanceof ApiError && e.status === 409
                ? "cancelFirst"
                : problem(e, "security"),
            );
          } finally {
            lock(false);
          }
        }}
      >
        <select
          aria-label={t("security")}
          disabled={busy}
          value={action}
          onChange={(e) => {
            choose(e.target.value);
            show("");
            set("");
          }}
        >
          {["code", "change", "revoke", ...(deletable ? ["delete"] : [])].map(
            (k) => (
              <option key={k} value={k}>
                {t(k)}
              </option>
            ),
          )}
        </select>
        {action === "delete" && (
          <label>
            {t("verifyEmail")}
            <input
              name="confirmEmail"
              type="text"
              required
              autoComplete="off"
            />
            <small>{t("deleteConfirm")}</small>
          </label>
        )}
        {action === "code" && <p>{t("keepCode")}</p>}
        <Password t={t} />
        {action === "change" && (
          <>
            <Password name="replacement" fresh t={t} />
            <small>{t(deletable ? "credentialRules" : "strongPass")}</small>
            {deletable && <p>{t("pinNote")}</p>}
          </>
        )}
        <button className="solid" disabled={busy}>
          {t(action)}
        </button>
        {code && (
          <div className="private" data-private="">
            <code>{code}</code>
            <p>{t("keepCode")}</p>
            <button type="button" onClick={() => show("")}>
              {t("hide")}
            </button>
          </div>
        )}
        {msg && <p role="status">{t(msg)}</p>}
      </form>
    </details>
  );
}
Object.assign(labels, {
  serviceDown:
    "Server unavailable. Check the Supabase setup or try again later.|ସର୍ଭର ଉପଲବ୍ଧ ନାହିଁ। ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।|सर्वर उपलब्ध नहीं है। बाद में प्रयास करें।",
  resendConfirmation:
    "Resend confirmation email|ପୁଣି ନିଶ୍ଚିତକରଣ ଇମେଲ ପଠାନ୍ତୁ|पुष्टि ईमेल फिर भेजें",
  confirmationSent:
    "If confirmation is pending, check your inbox and spam folder for the new link.|ନିଶ୍ଚିତକରଣ ବାକି ଥିଲେ ନୂଆ ଲିଙ୍କ ପାଇଁ ଇନବକ୍ସ ଓ ସ୍ପାମ ଦେଖନ୍ତୁ।|यदि पुष्टि बाकी है तो नए लिंक के लिए इनबॉक्स और स्पैम देखें।",
  mailLimit:
    "Email limit reached. Check your inbox and spam folder or try again later.|ଇମେଲ ସୀମା ଶେଷ। ଇନବକ୍ସ ଓ ସ୍ପାମ ଦେଖନ୍ତୁ ବା ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।|ईमेल की सीमा पूरी हुई। इनबॉक्स और स्पैम देखें या बाद में कोशिश करें।",
  mailUnavailable:
    "The shop cannot send confirmation emails to this address yet. Contact the shopkeeper.|ଏହି ଠିକଣାକୁ ଇମେଲ ପଠାଇ ହେଉନାହିଁ। ଦୋକାନୀଙ୍କୁ ଜଣାନ୍ତୁ।|इस पते पर पुष्टि ईमेल नहीं भेज सकते। दुकानदार से संपर्क करें।",
  authDisabled:
    "The shop has disabled this sign-in or registration option. Contact the shopkeeper.|ଏହି ଲଗ୍ ଇନ୍ ବା ପଞ୍ଜୀକରଣ ବିକଳ୍ପ ବନ୍ଦ ଅଛି। ଦୋକାନୀଙ୍କୁ ଜଣାନ୍ତୁ।|यह लॉग इन या पंजीकरण विकल्प बंद है। दुकानदार से संपर्क करें।",
  passwordRejected:
    "The server requires a different password. Try a longer, unique password with letters and numbers.|ସର୍ଭର ଅନ୍ୟ ପାସୱାର୍ଡ ଚାହୁଁଛି। ଅକ୍ଷର ଓ ଅଙ୍କ ସହ ଏକ ଲମ୍ବା ନୂଆ ପାସୱାର୍ଡ ଦିଅନ୍ତୁ।|सर्वर को अलग पासवर्ड चाहिए। अक्षरों और अंकों वाला लंबा नया पासवर्ड दें।",
  confirmAccount:
    "Check your email for a confirmation link, then sign in. If already confirmed, sign in now.|ଇମେଲ ଲିଙ୍କରେ ନିଶ୍ଚିତ କରି ଲଗ୍ ଇନ୍ କରନ୍ତୁ।|ईमेल लिंक से पुष्टि करें और फिर लॉग इन करें।",
  confirmed:
    "Sign in with your confirmed email.|ନିଶ୍ଚିତ ଇମେଲରେ ଲଗ୍ ଇନ୍ କରନ୍ତୁ।|पुष्टि किए गए ईमेल से लॉग इन करें।",
  confirmationFailed:
    "This email link is invalid or expired. Request a fresh one.|ଇମେଲ ଲିଙ୍କ ଅବୈଧ। ନୂଆ ଲିଙ୍କ ମାଗନ୍ତୁ।|ईमेल लिंक अमान्य है। नया लिंक मांगें।",
  publicProductPhoto:
    "Public product photo (optional)|ସାର୍ବଜନୀନ ଉତ୍ପାଦ ଫଟୋ (ଇଚ୍ଛାଧୀନ)|सार्वजनिक उत्पाद फ़ोटो (वैकल्पिक)",
  clearPhoto: "Use illustration instead|ଚିତ୍ର ବ୍ୟବହାର କରନ୍ତୁ|चित्र का उपयोग करें",
  photoLimit:
    "Choose a JPG, PNG or WebP up to 10 MB.|୧୦ MB ଭିତରେ JPG, PNG ବା WebP ବାଛନ୍ତୁ।|10 MB तक का JPG, PNG या WebP चुनें।",

  contactId:
    "Mobile number (10 digits) or email|ମୋବାଇଲ ନମ୍ବର (୧୦ ଅଙ୍କ) ବା ଇମେଲ|मोबाइल नंबर (10 अंक) या ईमेल",
  badMobile:
    "Enter a 10-digit Indian mobile number or email.|୧୦ ଅଙ୍କର ଭାରତୀୟ ମୋବାଇଲ ନମ୍ବର ବା ଇମେଲ ଦିଅନ୍ତୁ।|10 अंकों का भारतीय मोबाइल नंबर या ईमेल डालें।",
  sms: "Verify mobile|ମୋବାଇଲ ଯାଞ୍ଚ କରନ୍ତୁ|मोबाइल सत्यापित करें",
  smsHint:
    "Enter the code from the SMS. If needed, resend it.|SMS ରେ ଆସିଥିବା କୋଡ୍ ଦିଅନ୍ତୁ। ଆବଶ୍ୟକ ହେଲେ ପୁଣି ପଠାନ୍ତୁ।|SMS से मिला कोड डालें। ज़रूरत हो तो फिर भेजें।",
  smsCode: "SMS code|SMS କୋଡ୍|SMS कोड",
  resendSms: "Resend SMS|ପୁଣି SMS ପଠାନ୍ତୁ|SMS फिर भेजें",
  badSms:
    "Invalid or expired SMS code.|SMS କୋଡ୍ ଭୁଲ ବା ଅବଧି ଶେଷ।|SMS कोड गलत है या समाप्त हो गया।",
  smsUnavailable:
    "Mobile login is unavailable. Contact the shopkeeper or use email.|ମୋବାଇଲ ଲଗ୍ ଇନ୍ ଉପଲବ୍ଧ ନାହିଁ। ଇମେଲ ଦିଅନ୍ତୁ।|मोबाइल लॉग इन उपलब्ध नहीं है। ईमेल इस्तेमाल करें।",
  loginHint:
    "Use the mobile number or email and password you registered with Mo Chasa.|ମୋ ଚାଷରେ ଦିଆଯାଇଥିବା ମୋବାଇଲ ନମ୍ବର ବା ଇମେଲ ଓ ପାସୱାର୍ଡ ଦିଅନ୍ତୁ।|मो चासा में पंजीकृत मोबाइल नंबर या ईमेल और पासवर्ड डालें।",
  registerHint:
    "Create your Mo Chasa account to save fields and send requests.|ଖେତ ତଥ୍ୟ ରଖିବା ଓ ଅନୁରୋଧ ପାଇଁ ଖାତା ଖୋଲନ୍ତୁ।|खेत की जानकारी और अनुरोधों के लिए खाता बनाएँ।",
  newPass: "New password|ନୂଆ ପାସୱାର୍ଡ|नया पासवर्ड",
  currentPass: "Password|ପାସୱାର୍ଡ|पासवर्ड",
  reveal: "Show password|ପାସୱାର୍ଡ ଦେଖନ୍ତୁ|पासवर्ड दिखाएँ",
  hide: "Hide|ଲୁଚାନ୍ତୁ|छिपाएँ",
  working: "Please wait…|ଅପେକ୍ଷା କରନ୍ତୁ…|प्रतीक्षा करें…",
  credentialRules:
    "Use a 4-digit PIN on this browser or a 6–128 character password on any device.|ଏହି ବ୍ରାଉଜରରେ ୪ ଅଙ୍କର ପିନ୍ ବା ସବୁ ଡିଭାଇସ ପାଇଁ ୬–୧୨୮ ଅକ୍ଷରର ପାସୱାର୍ଡ।|इस ब्राउज़र पर 4 अंकों का पिन या सभी डिवाइस के लिए 6–128 अक्षर का पासवर्ड रखें।",
  pinNote:
    "Use your own mobile number or email. A PIN works only in this browser. Save a recovery code under Account security before clearing data or changing phones.|ନିଜ ମୋବାଇଲ ନମ୍ବର ବା ଇମେଲ୍ ଦିଅନ୍ତୁ। ପିନ୍ କେବଳ ଏହି ବ୍ରାଉଜରରେ ଚାଲିବ। ଫୋନ ବଦଳାଇବା ବା ତଥ୍ୟ ହଟାଇବା ପୂର୍ବରୁ ଖାତା ସୁରକ୍ଷାରୁ କୋଡ୍ ରଖନ୍ତୁ।|अपना मोबाइल नंबर या ईमेल दें। पिन इसी ब्राउज़र में चलेगा। फ़ोन बदलने या डेटा मिटाने से पहले खाता सुरक्षा से रिकवरी कोड सहेजें।",
  pinMissing:
    "Use the browser where you created this PIN, or reset with your saved recovery code.|ପିନ୍ ତିଆରି କରିଥିବା ବ୍ରାଉଜର ବା ପୁନରୁଦ୍ଧାର କୋଡ୍ ବ୍ୟବହାର କରନ୍ତୁ।|पिन बनाने वाला ब्राउज़र या सहेजा रिकवरी कोड इस्तेमाल करें।",
  pinUnavailable:
    "PIN needs secure browser storage. Allow site data or use a longer password.|ପିନ୍ ପାଇଁ ବ୍ରାଉଜରରେ ତଥ୍ୟ ରଖିବାକୁ ଦିଅନ୍ତୁ ବା ଲମ୍ବା ପାସୱାର୍ଡ ଦିଅନ୍ତୁ।|पिन के लिए ब्राउज़र में डेटा रखने दें या लंबा पासवर्ड चुनें।",
  strongPass:
    "Use a valid email and a password of 6–128 characters.|ସଠିକ ଇମେଲ ଓ ୬–୧୨୮ ଅକ୍ଷରର ପାସୱାର୍ଡ ଦିଅନ୍ତୁ।|सही ईमेल और 6–128 अक्षर का पासवर्ड दें।",
  duplicate:
    "That mobile number or email is registered. Sign in or use a saved recovery code.|ମୋବାଇଲ ନମ୍ବର ବା ଇମେଲ ପଞ୍ଜୀକୃତ। ଲଗ୍ ଇନ୍ କରନ୍ତୁ କିମ୍ବା ପୁନରୁଦ୍ଧାର କୋଡ୍ ଦିଅନ୍ତୁ।|मोबाइल नंबर या ईमेल पंजीकृत है। लॉग इन करें या रिकवरी कोड दें।",
  badLogin:
    "Mobile number, email or password is incorrect. New here? Create an account first.|ମୋବାଇଲ ନମ୍ବର ବା ଇମେଲ ବା ପାସୱାର୍ଡ ଭୁଲ। ନୂଆ ହେଲେ ଖାତା ଖୋଲନ୍ତୁ।|मोबाइल नंबर या ईमेल या पासवर्ड गलत है। नए हैं तो पहले खाता बनाएँ।",
  expired:
    "Session expired. Please sign in again.|ପୁଣି ଲଗ୍ ଇନ୍ କରନ୍ତୁ।|फिर से लॉग इन करें।",
  cookieError:
    "Your browser did not keep the session. Open this page in a new tab and allow cookies.|ନୂଆ ଟ୍ୟାବ୍‌ରେ ଖୋଲି କୁକି ଅନୁମତି ଦିଅନ୍ତୁ।|नए टैब में खोलकर कुकी की अनुमति दें।",
  networkError:
    "Cannot reach the server. Check your connection and try again.|ସର୍ଭର ସଂଯୋଗ ହେଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।|सर्वर से संपर्क नहीं हुआ। फिर प्रयास करें।",
  signedIn: "Signed in|ଲଗ୍ ଇନ୍ ସଫଳ|लॉग इन सफल",
  tabOnly:
    "Private preview · signed in for this tab only|ଏହି ଟ୍ୟାବ୍ ପାଇଁ ଲଗ୍ ଇନ୍|केवल इस टैब में लॉग इन",
  slowDown:
    "Too many attempts. Try again in five minutes.|ପାଞ୍ଚ ମିନିଟ୍ ପରେ ଆଉଥରେ ଚେଷ୍ଟା କରନ୍ତୁ।|पाँच मिनट बाद प्रयास करें।",
  conflict:
    "Availability or records changed. Refresh and check your request.|ତଥ୍ୟ ବଦଳିଛି। ଯାଞ୍ଚ କରନ୍ତୁ।|जानकारी बदल गई। फिर से जाँचें।",
  forbidden:
    "This action needs additional permissions.|ଅନୁମତି ଆବଶ୍ୟକ।|अनुमति आवश्यक है।",
  badForm:
    "Check the dates, amounts and required fields.|ତାରିଖ ଓ ଆବଶ୍ୟକ ତଥ୍ୟ ଦେଖନ୍ତୁ।|तारीख, राशि और आवश्यक जानकारी जाँचें।",
  security: "Account security|ଖାତା ସୁରକ୍ଷା|खाता सुरक्षा",
  code: "Generate recovery code|ପୁନରୁଦ୍ଧାର କୋଡ୍ ତିଆରି|रिकवरी कोड बनाएँ",
  keepCode:
    "Save this code privately. It works once and replaces any previous code.|କୋଡ୍ ଗୋପନ ରଖନ୍ତୁ। ଥରେ ବ୍ୟବହାର କରିପାରିବେ। ପୁରୁଣା କୋଡ୍ ବାତିଲ ହେବ।|कोड सुरक्षित रखें। यह एक बार काम करता है और पुराना कोड रद्द करता है।",
  recover: "Reset password|ପାସୱାର୍ଡ ପୁନଃସେଟ୍|पासवर्ड रीसेट करें",
  recoveryHint:
    "Use the one-time code you saved under Account security.|ଖାତା ସୁରକ୍ଷାରେ ରଖିଥିବା କୋଡ୍ ଦିଅନ୍ତୁ।|खाता सुरक्षा से सहेजा कोड डालें।",
  recoveryKey: "Recovery code|ପୁନରୁଦ୍ଧାର କୋଡ୍|रिकवरी कोड",
  badCode:
    "Invalid or expired recovery code.|କୋଡ୍ ଭୁଲ ବା ଅବୈଧ।|कोड गलत या अमान्य है।",
  change: "Change password|ପାସୱାର୍ଡ ବଦଳାନ୍ତୁ|पासवर्ड बदलें",
  changed:
    "Password updated. Sign in again.|ପାସୱାର୍ଡ ବଦଳିଛି। ଲଗ୍ ଇନ୍ କରନ୍ତୁ।|पासवर्ड बदल गया। फिर लॉग इन करें।",
  revoke: "Sign out other devices|ଅନ୍ୟ ଉପକରଣରୁ ବାହାରନ୍ତୁ|अन्य उपकरणों से लॉग आउट",
  revoked: "Other sessions closed.|ଅନ୍ୟ ସେସନ୍ ବନ୍ଦ।|अन्य सत्र बंद।",
});
