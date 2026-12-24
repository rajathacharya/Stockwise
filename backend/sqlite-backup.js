import { DatabaseSync, backup } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.DATA_DIR || "./data";
const target = process.env.BACKUP_DIR || join(dir, "backups");
mkdirSync(target, {recursive:true});
const file = join(target, "stockwise-" + new Date().toISOString().replaceAll(":", "-") + ".sqlite");
const source = new DatabaseSync(join(dir,"stockwise.sqlite"), {readOnly:true});
try {
  await backup(source, file);
} finally { source.close(); }
const copy = new DatabaseSync(file);
try {
  if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
    throw Error("Backup integrity check failed");
  if (copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='sessions'").get())
    copy.exec("DELETE FROM sessions");
  console.log("Verified backup", file, copy.prepare("SELECT count(*) AS stores FROM stores").get());
} finally { copy.close(); }
