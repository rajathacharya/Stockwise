import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const dir = process.env.DATA_DIR || "./data";
const config = join(dir,"postgres.json");
if (!existsSync(config)) {
  await import("./sqlite-backup.js");
} else {
  const target = process.env.BACKUP_DIR || join(dir,"backups");
  mkdirSync(target,{recursive:true});
  const file = join(target,"stockwise-" + new Date().toISOString().replaceAll(":","-") + ".dump");
  const {host, port, user, database, password} = JSON.parse(readFileSync(config,"utf8"));
  const bin = process.env.PG_BIN || (process.platform === "win32"
    ? "C:/Program Files/PostgreSQL/19/bin" : "");
  execFileSync(join(bin,"pg_dump"), ["-h",host,"-p",String(port),"-U",user,"-d",database,
    "-Fc","--exclude-table-data=public.sessions","-f",file],
    {env:{...process.env,PGPASSWORD:password},windowsHide:true});
  execFileSync(join(bin,"pg_restore"),["--list",file],{windowsHide:true});
  console.log("PostgreSQL archive created and catalog checked",file);
}
