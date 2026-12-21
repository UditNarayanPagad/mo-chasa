// Normalize before PIN derivation and throttling so alternate formats share one identity.
export function accountId(value) {
  const text = value.trim().toLowerCase();
  if (text.includes("@")) return text;
  const digits = text
    .replace(/[୦-୯०-९]/g, (d) => String((d.charCodeAt(0) % 16) - 6))
    .replace(/[ ()-]/g, "");
  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(digits);
  return match ? "+91" + match[1] : text;
}
