// Convert a reviewed AGMARKNET JSON export locally. Do not send the file's
// metadata (it can include private request parameters) to the shop server.
export const ogd =
  "www.data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi";
export function reportsFromFile(kind, body, today) {
  const data = Array.isArray(body) ? body : body?.records;
  if (!Array.isArray(data) || data.length === 0 || data.length > 50)
    throw Error("Report count");
  const text = (value) => {
    if (typeof value !== "string" || !value.trim() || value.length > 100)
      throw Error("Invalid name");
    return value.trim();
  };
  if (
    kind !== "market" ||
    !data.some((row) => row?.modal_price !== undefined)
  ) {
    const keys = [
      "name",
      "location",
      "date",
      "source",
      kind === "market" ? "price" : "rain",
    ];
    return data.map((row) =>
      Object.fromEntries(keys.map((key) => [key, row[key]])),
    );
  }
  return data.map((r) => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text(r.arrival_date));
    if (!match) throw Error("Expected DD/MM/YYYY");
    const [, d, m, y] = match;
    const date = y + "-" + m + "-" + d;
    if (new Date(date).toISOString().slice(0, 10) !== date || date > today)
      throw Error("Invalid date");
    if (
      !/^\d+(\.\d+)?$/.test(String(r.modal_price)) ||
      Number(r.modal_price) <= 0
    )
      throw Error("Invalid rate");
    const name = [
      text(r.commodity),
      r.variety && text(r.variety),
      r.grade && text(r.grade),
      "modal ₹/quintal",
    ]
      .filter(Boolean)
      .join(" · ");
    const location = [text(r.market), text(r.district), text(r.state)].join(
      ", ",
    );
    return {
      date,
      name,
      location,
      price: Number(r.modal_price),
      source:
        "AGMARKNET · Directorate of Marketing & Inspection · data.gov.in · GODL India",
    };
  });
}
