import { openDB } from "idb";
export class PinError extends Error {}
const digits = /^\d{4}$/;
export function isPin(value: string) {
  return digits.test(value);
}
// Keep a non-exportable per-browser key separate from the farm records. A PIN
// by itself is never a remote password. Login cannot recreate a missing key.
export async function credential(email: string, value: string, create = false) {
  if (!isPin(value)) return value;
  try {
    const db = await openDB("mo-device-login", 1, {
      upgrade(db) {
        db.createObjectStore("keys");
      },
    });
    try {
      const candidate = create
        ? await crypto.subtle.generateKey(
            { name: "HMAC", hash: "SHA-256" },
            false,
            ["sign"],
          )
        : undefined;
      const tx = db.transaction("keys", "readwrite");
      let key: CryptoKey = await tx.store.get("browser");
      if (!key && candidate) {
        await tx.store.add(candidate, "browser");
        key = candidate;
      }
      await tx.done;
      if (!key) throw new PinError("pinMissing");
      const data = new TextEncoder().encode(
        JSON.stringify(["mo-chasa", email.trim().toLowerCase(), value]),
      );
      const bytes = await crypto.subtle.sign("HMAC", key, data);
      return "Mc1!" + btoa(String.fromCharCode(...new Uint8Array(bytes)));
    } finally {
      db.close();
    }
  } catch (e) {
    if (e instanceof PinError) throw e;
    throw new PinError("pinUnavailable");
  }
}
