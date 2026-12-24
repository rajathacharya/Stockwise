import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { update } from "./inventory.js";
import { sample } from "./sample.js";

export async function openPostgres(dir) {
  const config = join(dir, "postgres.json");
  if (!existsSync(config)) return null;
  const { Pool } = await import("pg");
  const pool = new Pool({...JSON.parse(readFileSync(config, "utf8")), connectionTimeoutMillis: 5000});
  pool.on("error", error => console.error("PostgreSQL pool error", error.code));
  await pool.query("SELECT name FROM stores LIMIT 1");
  return postgresStore(pool);
}

export function postgresStore(pool) {
  const query = (sql, args) => pool.query(sql, args);
  return {
    query,
    // Account queries only use question marks for positional parameters.
    prepare(sql) {
      let i = 0;
      const statement = sql.replaceAll("?", () => "$" + ++i);
      return {
        all: async (...args) => (await query(statement, args)).rows,
        get: async (...args) => (await query(statement, args)).rows[0],
        run: async (...args) => ({changes:(await query(statement, args)).rowCount}),
      };
    },
    async handle(name, action, body, businessName) {
      const read = async () => (await query(
        "SELECT revision, contents FROM stores WHERE name=$1", [name])).rows[0];
      let row = await read();
      if (!row && businessName) {
        const initial = name.endsWith(":demo") ? sample() : {products:[],sales:[]};
        initial.profile = {name:businessName};
        await query("INSERT INTO stores VALUES ($1,0,$2) ON CONFLICT DO NOTHING",
          [name, JSON.stringify(initial)]);
        row = await read();
      }
      const store = JSON.parse(row.contents);
      if (!action) return {store,revision:row.revision};
      if (body?.revision !== row.revision) return null;
      update(store, action, body.data);
      const result = await query(
        "UPDATE stores SET contents=$1,revision=revision+1 WHERE name=$2 AND revision=$3",
        [JSON.stringify(store),name,row.revision]);
      return result.rowCount ? {store,revision:row.revision+1} : null;
    },
  };
}
