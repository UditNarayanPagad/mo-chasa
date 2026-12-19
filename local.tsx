import { openDB } from "idb";
type RecordData = Record<string, string | number>;
const db = () =>
  openDB("mo-device", 2, {
    upgrade(database) {
      database.createObjectStore("metadata");
      if (!database.objectStoreNames.contains("records"))
        database.createObjectStore("records", {
          keyPath: "id",
          autoIncrement: true,
        });
    },
  });
export async function device(path: string, data: RecordData = {}) {
  const database = await db();
  if (path === "save") {
    const record = { ...data };
    if (!record.id) delete record.id;
    await database.put("records", record);
  }
  if (path === "remove") await database.delete("records", data.id);
  const rows = await database.getAll("records");
  database.close();
  return rows.reverse();
}

export async function snapshot() {
  const dbStore = await db();
  try {
    const tx = dbStore.transaction(["metadata", "records"], "readwrite");
    const meta = tx.objectStore("metadata");
    let deviceId = await meta.get("key");
    if (!deviceId) {
      deviceId = crypto.randomUUID();
      await meta.put(deviceId, "key");
    }
    const rows = await tx.objectStore("records").getAll();
    await tx.done;
    return { deviceId, rows };
  } finally {
    dbStore.close();
  }
}
