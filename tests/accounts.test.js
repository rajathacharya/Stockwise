import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("business sessions isolate real and demo data and reject stale tabs", async t => {
  const dir = mkdtempSync(join(tmpdir(), "stockwise-auth-"));
  const child = spawn(process.execPath, ["backend/server.js"], {
    env: {...process.env, NODE_ENV:"test", PORT:"0", DATA_DIR:dir, STORE_PASSWORD:"test-owner-only",
      STOCKWISE_ADMIN_KEY:"temporary-test-key-for-admin"},
    stdio:["ignore","pipe","inherit"], windowsHide:true,
  });
  t.after(async () => {
    if (child.exitCode === null) {
      const done = once(child,"exit");
      child.kill();
      await done;
    }
    rmSync(dir, { recursive:true });
  });
  const [line] = await once(child.stdout,"data",{signal:AbortSignal.timeout(10000)});
  const base = "http://127.0.0.1:" + String(line).trim().split(" ").pop();
  async function call(path,cookie="",data,id="",status=200) {
    const res = await fetch(base + path, {
      method:data ? "POST" : "GET", body:JSON.stringify(data),
      headers:{cookie,"Content-Type":"application/json","X-Business":id},
    });
    const result = await res.json();
    assert.equal(res.status,status,JSON.stringify(result).slice(0,100));
    return {...result,cookie:res.headers.get("set-cookie")?.split(";")[0]};
  }
  await call("/api/store","",undefined,"",401);
  await call("/auth/owner","",{},"",401);
  const entry = {name:"First",email:"first@example.org",password:"test passphrase 1"};
  const a = (await call("/auth/register","",entry)).cookie;
  const first = await call("/api/store",a);
  const product = {name:"Private",code:"1",price:20,cost:5,min:1,stock:10};
  const write = {revision:0,data:product};
  await call("/api/store/products",a,write,first.business);
  const b = (await call("/auth/register","",{...entry,name:"Second",email:"second@example.org"})).cookie;
  assert.equal((await call("/api/store",b)).store.products.length,0);
  assert.equal((await call("/api/demo",b)).store.profile.name,"Second");
  assert.equal((await call("/api/demo",a)).store.profile.name,"First");
  await call("/api/store/products",b,write,first.business,401);
  await call("/auth/logout",a,{});
  await call("/api/store",a,undefined,"",401);
  const login = await call("/auth/login","",entry);
  assert.equal((await call("/api/store",login.cookie)).store.products[0].name,"Private");
  const owner = await call("/auth/owner","",{password:"test-owner-only"});
  assert.equal((await call("/api/store",owner.cookie)).business,"owner");
  const add = (role,revision,status=200)=>call("/api/store/staff",login.cookie,
    {data:{role,name:"Staff",revision}},first.business,status);
  const invited = await add("Cashier",-1);
  await add("Viewer",0,400);
  const signIn = async password => (await call("/auth/access","",{password})).cookie;
  const cashier = await signIn(invited.code);
  const info = await call("/api/store",cashier);
  assert.equal(info.role,"Cashier");
  assert.equal(info.store.products[0].cost,undefined);
  assert.equal(info.team.length,0);
  await call("/api/store/products",cashier,write,info.business,403);
  await call("/api/store/staff",cashier,write,info.business,403);
  const issued = await call("/api/store/invoices",cashier,{revision:1,
    data:{customer:"A",phone:"123-456-7890",lines:[{id:0,qty:1}]}},info.business);
  assert.equal(issued.store.invoices[0].phone,"1234567890");
  await call("/api/store/payments",cashier,{revision:2,
    data:{invoice:"INV-00001",amount:5,method:"Cash"}},info.business);
  const admin = await signIn("temporary-test-key-for-admin");
  const dashboard = await call("/api/store",admin);
  assert.equal(dashboard.accounts.length,2);
  assert.equal(dashboard.store,undefined);
  const change = (revision,suspended,until="")=>({data:{
    id:first.business,plan:"Business",until,revision,suspended}});
  await call("/api/store/subscription",login.cookie,change(0,true),first.business,403);
  const plan = data=>call("/api/store/subscription",admin,data,"admin");
  await plan(change(0,true));
  await call("/api/demo",cashier,undefined,"",403);
  await call("/api/store",login.cookie,undefined,"",403);
  await plan(change(1,false,"2000-01-01"));
  await call("/api/store",login.cookie,undefined,"",403);
  await plan(change(2,false));
  const viewer = await signIn((await add("Viewer",3)).code);
  const view = await call("/api/store",viewer);
  assert.equal(view.store.invoices[0].payments[0].amountPaise,500);
  await call("/api/store/payments",viewer,write,view.business,403);
  await call("/api/store/staff",login.cookie,
    {data:{revision:4,remove:invited.team[0].id}},first.business);
  await call("/api/store",cashier,undefined,"",401);
  await call("/auth/access","",{password:invited.code},"",401);
});
