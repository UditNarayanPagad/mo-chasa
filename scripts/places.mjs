// Input: decompressed data/pincodes.json.gz from india-pincode@2.5.9 (MIT).
import { readFileSync, writeFileSync } from "node:fs";
const source = JSON.parse(readFileSync(process.argv[2], "utf8")).filter(
  (r) => r.s === "ODISHA" && /^7[567]\d{4}$/.test(r.p),
);
const valid = ({ a, n }) => 17.75 <= a && a <= 22.65 && 81.3 <= n && n <= 87.55;
const median = (values) => {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return (values[mid] + values[values.length - 1 - mid]) / 2;
};
const center = (list) => ({
  a: median(list.map((r) => r.a)),
  n: median(list.map((r) => r.n)),
});
const distance = (r, c) => Math.hypot(111 * (r.a - c.a), 104 * (r.n - c.n));
const districts = Object.groupBy(source.filter(valid), (r) => r.i);
const centers = Object.fromEntries(
  Object.entries(districts).map(([k, list]) => [k, center(list)]),
);
const usable = (r) => valid(r) && distance(r, centers[r.i]) < 135;
const byPin = Object.groupBy(source.filter(usable), (r) => r.i + r.p);
const result = new Map();
for (const r of source) {
  const group = byPin[r.i + r.p];
  if (!group) continue;
  const mid = center(group);
  const fallback = !usable(r) || distance(r, mid) > 35;
  const { a, n } = fallback ? mid : r;
  const name = r.o
    .replace(/\s+(?:B\.?O|S\.?O|H\.?O)\.?(?:\s*\([^)]*\))?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const district = r.i[0] + r.i.slice(1).toLowerCase();
  const entry = [name, district, +a.toFixed(4), +n.toFixed(4), r.p];
  if (fallback) entry.push(true);
  const key = name + district + r.p;
  if (!result.has(key) || !fallback) result.set(key, entry);
}
const all = [...result.values()].sort(
  (a, b) => a[0].localeCompare(b[0], "en") || a[1].localeCompare(b[1], "en"),
);
console.log(
  all.length,
  "postal localities,",
  new Set(all.map((x) => x[1])).size,
  "districts,",
  all.filter((x) => x[5]).length,
  "PIN-area estimates",
);
writeFileSync("public/odisha.json", JSON.stringify(all) + "\n");
