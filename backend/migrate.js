import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { postgresStore } from "./postgres.js";

const dir = process.env.DATA_DIR || "./data";
const target = join(dir, "postgres.json");
if (existsSync(target)) throw Error("PostgreSQL configuration already exists.");
const db = new DatabaseSync(join(dir, "stockwise.sqlite"), {readOnly:true});
const stores = db.prepare("SELECT name,revision,contents FROM stores").all();
const businesses = db.prepare("SELECT id,email,name,salt,password FROM businesses").all();
for (const row of stores) {
  const data = JSON.parse(row.contents);
  if (row.name.startsWith("access:") && Array.isArray(data.team)) continue;
  if (!Array.isArray(data.sales) || !Array.isArray(data.products)) throw Error("Invalid store");
}
for (const name of ["demo","store"])
  if (!stores.some(row => row.name === name)) throw Error("Missing original store");
db.close();
console.log("Source validated:", stores.length, "stores,", businesses.length, "accounts.");

async function migrate() {
  const { Client } = await import("pg");
  const admin = {host:"127.0.0.1", port:5432, database:"postgres", user:"postgres",
    password:process.env.STOCKWISE_ADMIN_PASSWORD, connectionTimeoutMillis:5000};
  if (!admin.password) throw Error("Run the PowerShell setup.");
  delete process.env.STOCKWISE_ADMIN_PASSWORD;
  const root = new Client(admin);
  await root.connect();
  const suffix = randomBytes(6).toString("hex");
  const database = "stockwise_" + suffix;
  const user = "stockwise_app_" + suffix;
  const password = randomBytes(32).toString("hex");
  const config = {host:admin.host, port:admin.port, database, user, password};
  try {
    // Unique generated identifiers keep existing databases untouched.
    await root.query("CREATE DATABASE " + database + " TEMPLATE template0 ENCODING 'UTF8'");
    console.log("Created database",database);
    await root.query("CREATE ROLE " + user + " LOGIN PASSWORD '" + password + "'");
    await root.query("REVOKE ALL ON DATABASE " + database + " FROM PUBLIC");
    await root.query("GRANT CONNECT ON DATABASE " + database + " TO " + user);
  } finally { await root.end(); }

  const conn = new Client({...admin,database});
  await conn.connect();
  try {
    await conn.query("BEGIN");
    await conn.query(`
      CREATE TABLE stores(name TEXT PRIMARY KEY, revision INTEGER NOT NULL, contents TEXT NOT NULL);
      CREATE TABLE businesses(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
        salt TEXT NOT NULL, password BYTEA NOT NULL);
      CREATE TABLE sessions(hash TEXT PRIMARY KEY, business TEXT NOT NULL, expires BIGINT NOT NULL);
      GRANT USAGE ON SCHEMA public TO ${user};
      GRANT SELECT, INSERT, UPDATE ON stores TO ${user};
      GRANT SELECT, INSERT ON businesses TO ${user};
      GRANT SELECT, INSERT, DELETE ON sessions TO ${user};
    `);
    for (const b of businesses)
      await conn.query("INSERT INTO businesses VALUES($1,$2,$3,$4,$5)",
        [b.id,b.email,b.name,b.salt,Buffer.from(b.password)]);
    for (const s of stores)
      await conn.query("INSERT INTO stores VALUES($1,$2,$3)", [s.name,s.revision,s.contents]);
    for (const table of ["stores","businesses"]) {
      const rows = (await conn.query("SELECT * FROM " + table)).rows;
      const source = table === "stores" ? stores : businesses;
      const key = table === "stores" ? "name" : "id";
      if (rows.length !== source.length) throw Error("Row count mismatch");
      for (const row of source) {
        const expected = {...row};
        if (table === "businesses") expected.password = Buffer.from(row.password);
        if (!isDeepStrictEqual(expected,rows.find(r => r[key] === row[key])))
          throw Error("Verification failed for " + table);
      }
    }
    await conn.query("COMMIT");
  } catch (error) {
    await conn.query("ROLLBACK");
    throw error;
  } finally { await conn.end(); }

  const app = new Client(config);
  await app.connect();
  try {
    const api = postgresStore(app);
    await app.query("BEGIN");
    const original = await api.handle("store");
    const change = {revision:original.revision, data:{name:"Migration check"}};
    if (!await api.handle("store","profile",change) || await api.handle("store","profile",change))
      throw Error("Revision check failed");
    await app.query("ROLLBACK");
    if (!isDeepStrictEqual(original,await api.handle("store"))) throw Error("Rollback check failed");
  } finally { await app.end(); }
  writeFileSync(target + ".tmp", JSON.stringify(config), {mode:0o600,flag:"wx"});
  renameSync(target + ".tmp",target);
  console.log("PostgreSQL verified and enabled. Sign in again after restart.");
}
if (!process.argv.includes("--check")) {
  try { await migrate(); }
  catch (error) {
    console.error("Migration failed. SQLite retained.", error.code || error.name);
    process.exitCode = 1;
  }
}
