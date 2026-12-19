// Some embedded browsers deny storage. Keep browsing and sign-in usable in memory.
export function getPref(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export function readList<T>(key: string): T[] {
  try {
    const list = JSON.parse(getPref(key) || "[]");
    if (Array.isArray(list)) return list;
  } catch {}
  return [];
}
