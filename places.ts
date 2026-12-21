export type Town = [string, string, number, number, string?, boolean?];
const districtAlias: Record<string, string> = {
  Baleshwar: "Balasore Baleswar",
  Anugul: "Angul",
  Kendujhar: "Keonjhar",
  Khordha: "Khurda Khorda",
  Sonepur: "Subarnapur",
  Jajapur: "Jajpur",
  Jagatsinghapur: "Jagatsinghpur",
  Sundargarh: "Sundergarh",
  Balangir: "Bolangir",
};
const clean = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[୦-୯०-९]/g, (d) => String((d.charCodeAt(0) % 16) - 6))
    .replace(/[.,()_-]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
export function directory(rows: Town[]) {
  const indexed = rows.map((town) => {
    const [name, region, , , pin] = town,
      n = clean(name);
    return {
      town,
      name: n,
      joined: n.replaceAll(" ", ""),
      keys: clean(
        [
          name,
          region,
          pin,
          districtAlias[region],
          pin ? "Odisha" : "",
          n.replaceAll(" ", ""),
        ].join(" "),
      ),
    };
  });
  return (query: string) => {
    const q = clean(query);
    if (!q) return [];
    const terms = q.split(" "),
      flat = terms.join("");
    return indexed
      .filter(
        (x) =>
          terms.every((term) => x.keys.includes(term)) ||
          x.joined.includes(flat),
      )
      .map((x) => ({
        town: x.town,
        rank:
          x.name === q
            ? 0
            : x.joined === flat
              ? 1
              : x.name.startsWith(q)
                ? 2
                : x.joined.startsWith(flat)
                  ? 3
                  : x.town[4]?.startsWith(q)
                    ? 4
                    : x.name.includes(terms[0])
                      ? 5
                      : 6,
      }))
      .sort((a, b) => a.rank - b.rank)
      .map((x) => x.town);
  };
}

// GPS labels are approximate. Skip PIN centroids shared by unrelated villages.
export function nearestTown(rows: Town[], lat: number, lon: number) {
  const scale = Math.cos((lat * Math.PI) / 180);
  let closest: Town | undefined;
  let distance = 25; // km
  for (const town of rows) {
    if (town[5]) continue;
    const km = 111.2 * Math.hypot(town[2] - lat, (town[3] - lon) * scale);
    if (km < distance) {
      distance = km;
      closest = town;
    }
  }
  return closest;
}
