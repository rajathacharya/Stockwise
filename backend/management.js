import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { InputError } from "./inventory.js";

const digest = value => createHash("sha256").update(value).digest("hex");
const seats = new Map([["Starter",1],["Business",5],["Premium",15]]);
const today = () => new Date().toLocaleDateString("sv-SE");
function check(value, message) {
  if (!value) throw new InputError(message);
}

export function management(db, dir, production) {
  const file = join(dir,"admin-key.txt");
  let secret = process.env.STOCKWISE_ADMIN_KEY;
  if (!production && !secret) {
    if (!existsSync(file)) writeFileSync(file,randomBytes(32).toString("hex"),{flag:"wx",mode:0o600});
    secret = readFileSync(file,"utf8").trim();
  }
  const admin = secret?.length >= 24 ? "admin:" + digest(secret) : null;

  async function load(id) {
    const row = await db.prepare("SELECT revision,contents FROM stores WHERE name=?").get("access:"+id);
    const data = row ? JSON.parse(row.contents) : {plan:"Starter",until:"",suspended:false,team:[]};
    return {...data,revision:row?.revision ?? -1};
  }
  function summary(data) {
    const {plan,until,suspended,revision} = data;
    const status = suspended ? "Suspended" : until && until < today() ? "Expired" : "Active";
    return {plan,until,status,revision,limit:seats.get(plan)};
  }
  async function save(id,data) {
    const {revision,...fields} = data;
    const key = "access:"+id, json = JSON.stringify(fields);
    const result = revision === -1
      ? await db.prepare("INSERT INTO stores VALUES (?,0,?) ON CONFLICT DO NOTHING").run(key,json)
      : await db.prepare("UPDATE stores SET contents=?,revision=revision+1 WHERE name=? AND revision=?")
          .run(json,key,revision);
    check(result.changes,"Settings changed. Reload and retry.");
  }
  async function resolve(session) {
    if (!session) return null;
    if (session.id === admin) return {role:"Admin",id:"admin"};
    if (session.id.startsWith("admin:")) return null;
    const [tenant,hash] = session.id.split(":");
    const access = await load(tenant);
    const member = hash && access.team.find(person=>person.hash === hash);
    if (hash && !member) return null;
    const account = member && tenant !== "owner"
      ? await db.prepare("SELECT name FROM businesses WHERE id=?").get(tenant) : session;
    return {tenant,id:member ? tenant+":"+member.id : tenant, name:account.name,
      role:member?.role || "Owner", staffName:member?.name,access};
  }
  async function login(code) {
    if (admin && "admin:"+digest(code) === admin) return admin;
    const [tenant,key] = code.split(".");
    if (!/^(owner|[a-f0-9]{64})$/.test(tenant) || !key) return null;
    const id = tenant+":"+digest(code);
    return await resolve({id}) ? id : null;
  }
  async function dashboard() {
    const rows = await db.prepare("SELECT id,email,name FROM businesses ORDER BY name").all();
    const accounts = [];
    for (const row of rows) {
      const access = await load(row.id);
      accounts.push({...row,...summary(access),members:access.team.length});
    }
    return accounts;
  }
  async function subscribe(d) {
    check(typeof d?.id === "string" && await db.prepare("SELECT id FROM businesses WHERE id=?").get(d.id),
      "Business not found.");
    const access = await load(d.id);
    check(d.revision === access.revision,"Reload the account list.");
    check(seats.has(d.plan) && seats.get(d.plan) >= access.team.length,"Choose a plan with enough staff seats.");
    check(typeof d.suspended === "boolean" && typeof d.until === "string" &&
      (!d.until || (/^\d{4}-\d\d-\d\d$/.test(d.until) && Number.isFinite(Date.parse(d.until)) &&
      new Date(d.until).toISOString().startsWith(d.until))),"Invalid subscription.");
    await save(d.id,{...access,plan:d.plan,until:d.until,suspended:d.suspended});
  }
  async function staff(user,d) {
    const access = user.access;
    check(d?.revision === access.revision,"Reload the team list.");
    let code;
    if (d.remove) {
      check(access.team.some(p=>p.id===d.remove),"Unknown team member.");
      access.team = access.team.filter(p=>p.id!==d.remove);
    } else {
      check(access.team.length < seats.get(access.plan),"No staff seats available.");
      check(typeof d.name === "string" && d.name.trim() && d.name.length <= 80 &&
        ["Cashier","Viewer"].includes(d.role),"Enter a name and select a role.");
      code = user.tenant+"."+randomBytes(24).toString("hex");
      access.team.push({id:randomBytes(12).toString("hex"),name:d.name.trim(),role:d.role,hash:digest(code)});
    }
    await save(user.tenant,access);
    access.revision++;
    return code;
  }
  function info(user) {
    return {role:user.role,staffName:user.staffName,subscription:summary(user.access),
      team:user.role==="Owner" ? user.access.team.map(({id,name,role})=>({id,name,role})) : []};
  }
  return {login,resolve,dashboard,subscribe,staff,info};
}
