export function money(rupees: number) {
  return "₹" + rupees.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
export function exportCsv(
  file: string,
  rows: (string | number | null | undefined)[][],
) {
  const text = rows
    .map((row) =>
      row
        .map((value) => {
          let raw = String(value ?? "");
          if (typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(raw))
            raw = "'" + raw;
          return '"' + raw.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = file + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const offsetDay = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
export function shortDate(day: string, locale: string) {
  return new Date(day).toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}
