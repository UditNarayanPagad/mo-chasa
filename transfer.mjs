import { z } from "zod";
import { transaction } from "./commerce.mjs";

export function transfers(app, db, schemas, add) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS transfers(owner TEXT,device TEXT,local_id INTEGER,record_id INTEGER,PRIMARY KEY(owner,device,local_id));`,
  );
  const envelope = z.object({
    deviceId: z.uuid(),
    rows: z
      .array(
        z.looseObject({
          kind: z.enum(["farm", "activity", "task", "expense", "assessment"]),
          id: z.number().int().positive(),
        }),
      )
      .min(1)
      .max(500),
  });
  app.post("/api/transfer", async (c) => {
    const user = c.get("user");
    if (!user) return c.body(null, 401);
    const result = envelope.safeParse(await c.req.json());
    if (!result.success) return c.body(null, 400);
    const { deviceId, rows } = result.data;
    // Preserve links within a snapshot. Re-importing never overwrites cloud edits.
    rows.sort((a, b) => Number(b.kind === "farm") - Number(a.kind === "farm"));
    if (new Set(rows.map((r) => r.id)).size !== rows.length)
      return c.body(null, 400);
    const owner = user.email;
    return transaction(db, () => {
      let added = 0;
      const prior = (id) =>
        db
          .prepare(
            "SELECT record_id FROM transfers WHERE owner=? AND device=? AND local_id=?",
          )
          .get(owner, deviceId, id)?.record_id;
      for (const row of rows) {
        if (prior(row.id)) continue;
        const parsed = z.object(schemas[row.kind]).safeParse(row);
        if (!parsed.success) return c.body(null, 400);
        const data = parsed.data;
        if (data.target && data.target < data.date) return c.body(null, 400);
        if (data.fieldId) {
          const field = prior(data.fieldId);
          if (
            !field ||
            !db
              .prepare(
                "SELECT id FROM records WHERE owner=? AND id=? AND kind='farm'",
              )
              .get(owner, field)
          )
            return c.body(null, 409);
          data.fieldId = field;
        }
        const id = add(owner, row.kind, data).lastInsertRowid;
        db.prepare("INSERT INTO transfers VALUES(?,?,?,?)").run(
          owner,
          deviceId,
          row.id,
          id,
        );
        added++;
      }
      return c.json({ added });
    });
  });
}
