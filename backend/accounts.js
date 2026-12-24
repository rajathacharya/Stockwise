import { management } from "./management.js";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const token = () => randomBytes(32).toString("hex");
const digest = value => createHash("sha256").update(value).digest("hex");
const lifetime = 12 * 60 * 60;
const hash = (password, salt) => derive(password, salt, 64, {
  N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024,
});

export function accounts(file, ownerPassword, production, postgres, dir) {
  const db = postgres || new DatabaseSync(file);
  if (!postgres) db.exec(`
    CREATE TABLE IF NOT EXISTS businesses (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
      salt TEXT NOT NULL, password BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, business TEXT NOT NULL, expires INTEGER NOT NULL
    );
  `);
  const manage = management(db,dir,production);
  const localOwner = !production && !ownerPassword;
  const cookie = production ? "__Host-stockwise" : "stockwise";
  const sessionKey = req => digest((req.headers.cookie || "").split(/; */)
    .find(part => part.startsWith(cookie + "="))?.slice(cookie.length + 1) || "");
  function current(req) {
    return db.prepare(`SELECT business AS id, name FROM sessions
      LEFT JOIN businesses ON business=id WHERE hash=? AND expires>?`)
      .get(sessionKey(req), Date.now());
  }
  let busy = 0, attempts = 0, reset = 0;
  async function auth(action, req, res, send, body) {
    const setCookie = (value, age) => res.setHeader("Set-Cookie",
      cookie + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" +
      age + (production ? "; Secure" : ""));
    if (action === "logout") {
      await db.prepare("DELETE FROM sessions WHERE hash=?").run(sessionKey(req));
      setCookie("", 0);
      return send(200, {ok:true});
    }
    if (Date.now() >= reset) {
      reset = Date.now() + 60000;
      attempts = 0;
    }
    if (++attempts > 60 || busy >= 2)
      return send(429, {error:"Too many sign-in requests. Try again in a minute."});
    if (action === "register" && production && process.env.ALLOW_REGISTRATION !== "true")
      return send(403, {error:"Registration is closed. Contact the store administrator."});
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = body?.password ?? "";
    const denied = () => send(401, {error:"Check your sign-in details."});
    if (typeof password !== "string" || password.length > 256) return denied();
    let id;
    if (action === "access") {
      id = await manage.login(password.trim());
      if (!id) return denied();
    } else if (action === "owner") {
      if (!localOwner && !timingSafeEqual(Buffer.from(digest(password)), Buffer.from(digest(ownerPassword))))
        return denied();
      id = "owner";
    } else {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
        return send(400, {error:"Enter a valid email."});
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (action === "register" && (!name || name.length > 100 || password.length < 12))
        return send(400, {error:"Enter a business name and a password of at least 12 characters."});
      const row = await db.prepare("SELECT * FROM businesses WHERE email=?").get(email);
      const salt = row?.salt || token();
      busy++;
      let key;
      try { key = await hash(password, salt); } finally { busy--; }
      if (action === "register") {
        id = token();
        if (!(await db.prepare("INSERT INTO businesses VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING")
          .run(id,email,name,salt,key)).changes)
          return send(409,{error:"Unable to register this address. Try signing in."});
      } else {
        if (!row || !timingSafeEqual(key, row.password)) return denied();
        id = row.id;
      }
    }
    const value = token();
    await db.prepare("DELETE FROM sessions WHERE expires<=? OR hash=?").run(Date.now(),sessionKey(req));
    await db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(digest(value),id,Date.now()+lifetime*1000);
    setCookie(value,lifetime);
    send(200,{ok:true});
  }
  return {current, auth, localOwner, manage};
}
