import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openPostgres } from "./postgres.js";
import { accounts } from "./accounts.js";
import { inventory, InputError } from "./inventory.js";
process.env.TZ = process.env.TZ || "Asia/Kolkata";
const production = process.env.NODE_ENV === "production";
const password = process.env.STORE_PASSWORD;
if (production && (!password || password.length < 16))
  throw Error("Set STORE_PASSWORD to at least 16 characters.");
const dir = process.env.DATA_DIR || "./data";
mkdirSync(dir, { recursive: true });
const pg = await openPostgres(dir);
const stores = pg || inventory(join(dir, "stockwise.sqlite"));
const users = accounts(join(dir, "stockwise.sqlite"), password, production, pg, dir);
const files = new Map(
  [
    "index.html",
    "styles.css",
    "app.js",
    "charts.js",
    "api.js",
    "accounts.js",
    "reports.js",
    "forms.js",
    "billing.js",
    "management.js",
    "pricing.js",
  ].map((f) => [
    "/" + f,
    readFileSync(new URL("../frontend/" + f, import.meta.url)),
  ]),
);
const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  function send(status, data) {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  }
  try {
    const path = req.url.split("?")[0];
    if (path === "/health") {
      if (pg) await pg.query("SELECT 1");
      return send(200, { ok: true, database: pg ? "postgres" : "sqlite" });
    }
    if (
      !production &&
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "")
    )
      return send(403, { error: "Local requests only." });
    const file = path === "/" ? "/index.html" : path;
    if (files.has(file) && req.method === "GET") {
      const types = {
        html: "text/html",
        css: "text/css",
        js: "text/javascript",
      };
      res.writeHead(200, {
        "Content-Type": types[file.split(".").pop()] + "; charset=utf-8",
      });
      return res.end(files.get(file));
    }
    if (req.method === "POST" && (req.headers["sec-fetch-site"] === "cross-site" ||
        (req.headers.origin && req.headers.origin !== (production ? "https://" : "http://") + req.headers.host)))
      return send(403, {error:"Invalid origin."});
    const auth = path.match(/^\/auth\/(login|register|owner|access|logout)$/);
    const manage = users.manage;
    const user = auth ? null : await manage.resolve(await users.current(req));
    if (!auth && !user)
      return send(401, {error:"Sign in required.", localOwner:users.localOwner});
    if (!auth && req.headers["x-business"] && req.headers["x-business"] !== user.id)
      return send(401, {error:"Account changed. Reload."});
    const route = path.match(
      /^\/api\/(demo|store)(?:\/(products|sales|quotes|invoices|payments|profile|staff|subscription))?$/,
    );
    if (!route && !auth) return send(404, { error: "Unknown route." });
    const [, name, action] = route || auth;
    if (req.method !== (action || auth ? "POST" : "GET"))
      return send(405, { error: "Invalid method." });
    let body;
    if (action || auth) {
      if (req.headers["content-type"] !== "application/json")
        return send(415, { error: "JSON required." });
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8192)
          return send(413, { error: "Request too large." });
      }
      body = JSON.parse(raw);
    }
    if (auth) return await users.auth(name, req, res, send, body);
    if (action && req.headers["x-business"] !== user.id)
      return send(409, {error:"Reload before editing."});
    const forbidden = () => send(403,{error:"Your role does not allow this action."});
    if (user.role === "Admin") {
      if (action && action !== "subscription") return forbidden();
      if (action) await manage.subscribe(body?.data);
      return send(200,{business:"admin",role:"Admin",accounts:await manage.dashboard()});
    }
    if (action === "subscription") return forbidden();
    const info = manage.info(user);
    info.unprotected = user.tenant === "owner" && users.localOwner;
    if (info.subscription.status !== "Active")
      return send(403,{blocked:true,error:"Subscription " + info.subscription.status.toLowerCase() + ". Contact your administrator."});
    if (action === "staff") {
      if (user.role !== "Owner") return forbidden();
      if (info.unprotected && !body?.data?.remove)
        return send(403,{error:"Set STORE_PASSWORD before adding staff to the original store."});
      const code = await manage.staff(user,body?.data);
      return send(200,{...manage.info(user),code});
    }
    if (action && user.role !== "Owner" &&
        !(user.role === "Cashier" && ["invoices","payments"].includes(action))) return forbidden();
    const key = user.tenant === "owner" ? name : user.tenant + ":" + name;
    if (["invoices","payments"].includes(action) && body?.data && typeof body.data === "object")
      body.data.recordedBy = user.staffName || "Owner";
    const result = await stores.handle(key, action, body, user.name);
    if (!result)
      return send(409, {
        error: "Another update was saved. Reload before retrying.",
      });
    if (user.role === "Cashier") {
      result.store.sales = [];
      result.store.products = result.store.products.map(({id,name,stock,price,code}) =>
        ({id,name,stock,price,code}));
    }
    send(200, {...result, ...info, business:user.id});
  } catch (err) {
    if (err instanceof InputError) return send(400, { error: err.message });
    if (err instanceof SyntaxError)
      return send(400, { error: "Invalid JSON." });
    console.error(err);
    send(500, { error: "Database error." });
  }
});
server.listen(
  Number(process.env.PORT || 3000),
  production ? "0.0.0.0" : "127.0.0.1",
  () => console.log("Stockwise listening on port " + server.address().port),
);
