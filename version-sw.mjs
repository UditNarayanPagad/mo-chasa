import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const hash = createHash("sha256");
for (const file of readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => f.parentPath + "/" + f.name)
  .sort()) {
  hash.update(file).update(readFileSync(file));
}
const worker = "dist/sw.js";
writeFileSync(
  worker,
  readFileSync(worker, "utf8").replace(
    "mo-vBUILD",
    "mo-v" + hash.digest("hex").slice(0, 16),
  ),
);
