import { z } from "zod";
import { id, schemas, bookSchema, envelope } from "../schemas.mjs";

const dateOrder = (row) => !row.target || row.target >= row.date;
const rowSchemas = Object.fromEntries(
  Object.entries(schemas).map(([kind, fields]) => [
    kind,
    z.object(fields).refine(dateOrder),
  ]),
);
rowSchemas.product = z.object({
  ...schemas.product,
  photo: z.uuid().optional(),
});
const decision = z.object({
  id,
  status: z.enum(["accepted", "declined", "cancelled", "fulfilled"]),
  reply: z.string().trim().max(500).optional(),
});
const action = z.object({ id, type: z.enum(["settle", "void"]) });

// Never forward arbitrary client keys (including owner, price snapshots or roles) to SQL.
export function validate(op, input) {
  switch (op) {
    case "save": {
      const { kind, id: key, ...data } = input;
      if (typeof kind !== "string" || !Object.hasOwn(rowSchemas, kind)) return;
      return {
        kind,
        id: id.optional().parse(key),
        data: rowSchemas[kind].parse(data),
      };
    }
    case "remove":
      return { id: id.parse(input.id) };
    case "decision":
      return decision.parse(input);
    case "book":
      return z.union([action, bookSchema]).parse(input);
    case "import": {
      const kind = z.enum(["weather", "market"]).parse(input.kind);
      return {
        kind,
        reports: z.array(rowSchemas[kind]).min(1).max(50).parse(input.reports),
      };
    }
    case "transfer": {
      const { deviceId, rows } = envelope.parse(input);
      if (new Set(rows.map((r) => r.id)).size !== rows.length) return;
      rows.sort(
        (a, b) => Number(b.kind === "farm") - Number(a.kind === "farm"),
      );
      return {
        deviceId,
        rows: rows.map((row) => ({
          id: row.id,
          kind: row.kind,
          data: rowSchemas[row.kind].parse(row),
        })),
      };
    }
  }
}
