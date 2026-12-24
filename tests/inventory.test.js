import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { inventory } from "../backend/inventory.js";
test("stock, validation, stale writes, supplier quotes and persistence", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "stockwise-"));
  const file = join(dir, "test.sqlite");
  let db = inventory(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });
  const write = (action, revision, data) =>
    db.handle("store", action, { revision, data });
  const product = {
    name: "Cable",
    code: "001",
    price: 40,
    cost: 20,
    min: 2,
    stock: 5,
  };
  write("products", 0, product);
  assert.equal(write("products", 0, product), null);
  assert.throws(() => write("products", 1, product));
  const sale = { id: 0, qty: 3, date: "2025-01-01", price: 40 };
  assert.throws(() => write("sales", 1, { ...sale, qty: 6 }));
  write("sales", 1, sale);
  write("quotes", 2, { id: 0, supplier: "One", cost: 15 });
  db.close();
  db = inventory(file);
  const { store } = db.handle("store");
  assert.equal(store.products[0].stock, 2);
  assert.equal(store.sales[0].cost, 20);
  assert.equal(store.products[0].quotes[0][1], 15);
});
test("load scripts in HTML order, render all views and verify recommendations", async (t) => {
  const db = inventory(":memory:");
  t.after(() => db.close());
  const nodes = {};
  const context = vm.createContext({
    document: { getElementById: (id) => (nodes[id] ??= { value: "" }) },
    localStorage: {},
    window: { scrollTo() {} },
    fetch: async (url, opts) => ({ ok: true, json: () => opts.body
      ? db.handle("demo", url.split("/").pop(), JSON.parse(opts.body))
      : db.handle("demo") }),
  });
  const read = (f) => readFileSync("frontend/" + f, "utf8");
  for (const [, f] of read("index.html").matchAll(/<script[^>]+src="([^"]+)"/g))
    vm.runInContext(read(f), context, { filename: f });
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(nodes.content.innerHTML, /Purchase recommendations/);
  vm.runInContext("pages.forEach((_,i)=>go(i))", context);
  assert.equal(
    vm.runInContext("items.slice(0,3).map(p=>p.buy).join(',')", context),
    "55,15,0",
  );
  await vm.runInContext(`go(7);
    cart.set(items.find(p=>p.stock && p.price>2).id,1);
    terms={discount:"10", gst:"18", amount:"1", method:"UPI"};
    saveBill()`, context);
  assert.match(nodes.content.innerHTML, /Partially paid/);
  assert.match(nodes.content.innerHTML, /CGST 9%/);
  context.FormData = class {
    constructor() {
      return [["amount",vm.runInContext("balance(openedBill)/100", context)],["method","Cash"]];
    }
  };
  await vm.runInContext("takePayment({querySelector:()=>({})})", context);
  assert.match(nodes.content.innerHTML, /Payments &middot; Paid/);
  assert.match(nodes.content.innerHTML, /Balance due<\/span><b>₹0/);
  vm.runInContext("go(8)",context);
  assert.match(nodes.content.innerHTML,/Open invoice/);
  vm.runInContext('access={role:"Cashier"};go(0)',context);
  assert.match(nodes.nav.innerHTML,/Customers/);
  assert.doesNotMatch(nodes.nav.innerHTML,/Inventory|Team|Reports/);
  vm.runInContext('access={role:"Viewer"};go(7)',context);
  assert.doesNotMatch(nodes.content.innerHTML,/Record payment/);
  vm.runInContext('access={role:"Owner",team:[],subscription:{plan:"Starter",limit:1,status:"Active"}};go(9)',context);
  assert.match(nodes.content.innerHTML,/Add staff member/);
  vm.runInContext('access={role:"Admin",accounts:[]};render()',context);
  assert.match(nodes.content.innerHTML,/Business administration/);
});

test("invoices commit all lines together and preserve issued prices", (t) => {
  const db = inventory(":memory:");
  t.after(() => db.close());
  const write = (action, revision, data) =>
    db.handle("store", action, { revision, data });
  const item = { name: "Cable", code: "001", stock: 5, min: 1, price: 10.11, cost: 6 };
  write("products", 0, item);
  write("products", 1, { ...item, name: "Plug", code: "002" });
  const lines = [{ id: 0, qty: 3 }, { id: 1, qty: 6 }];
  const before = db.handle("store");
  assert.throws(() => write("invoices", 2, { lines }));
  assert.deepEqual(db.handle("store"), before);
  lines[1].qty = 1;
  const { store } = write("invoices", 2, { lines, customer: "Raj" });
  assert.equal(write("invoices", 2, { lines }), null);
  assert.deepEqual(store.products.map(p => p.stock), [2, 4]);
  assert.deepEqual(store.sales.map(s => s.invoice), ["INV-00001", "INV-00001"]);
  assert.equal(store.invoices[0].totalPaise, 4044);
  write("products", 3, { ...item, id: 0, price: 14 });
  assert.equal(db.handle("store").store.invoices[0].lines[0].price, 10.11);
  assert.equal(db.handle("demo").store.invoices, undefined);
});

test("discounts, GST, collections and rejected payments reconcile", (t) => {
  const db = inventory(":memory:");
  t.after(() => db.close());
  const write = (action, revision, data) =>
    db.handle("store", action, { revision, data });
  write("products", 0, {name:"Cable", code:"123", stock:5, price:100, cost:50, min:1});
  const order = {lines:[{id:0, qty:2}], discount:10, gst:18, method:"UPI", amount:100};
  for (const bad of [{discount:101}, {gst:-1}, {amount:213}, {method:"x"}])
    assert.throws(() => write("invoices", 1, {...order, ...bad}));
  const {store} = write("invoices", 1, order);
  const bill = store.invoices[0];
  assert.equal(bill.discountPaise, 2000);
  assert.equal(bill.taxPaise, 3240);
  assert.equal(bill.totalPaise, 21240);
  assert.equal(store.sales[0].netPaise, 18000);
  const receipt = {invoice:bill.invoice, method:"Cash", amount:112.40};
  for (const amount of [0,-1,112.41])
    assert.throws(() => write("payments", 2, {...receipt, amount}));
  const paid = write("payments", 2, receipt).store;
  assert.deepEqual(paid.invoices[0].payments.map(p=>p.amountPaise), [10000,11240]);
  assert.deepEqual(paid.sales, store.sales);
  assert.deepEqual(paid.products, store.products);
  assert.equal(write("payments", 2, receipt), null);
  assert.throws(() => write("payments", 3, receipt));
  const fixed = write("invoices", 3, {...order, discountType:"INR", taxType:"IGST"}).store;
  assert.equal(fixed.invoices[0].totalPaise, 22420);
});

test("PostgreSQL adapter preserves revisions and invoice data using a SQLite query double", async t => {
  const { postgresStore } = await import("../backend/postgres.js");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE stores(name TEXT PRIMARY KEY, revision INTEGER, contents TEXT)");
  const adapter = postgresStore({
    query(sql, args) {
      const statement = db.prepare(sql);
      const params = Object.fromEntries(args.map((value,index)=>["$"+(index+1),value]));
      if (sql.startsWith("SELECT")) return {rows:statement.all(params)};
      return {rowCount:statement.run(params).changes};
    },
  });
  const key = "test:store";
  const first = await adapter.handle(key,null,null,"Retail");
  assert.equal(first.store.profile.name,"Retail");
  const data = {name:"Item",stock:2,price:100,cost:20,min:0,code:"000"};
  await adapter.handle(key,"products",{revision:0,data});
  assert.equal(await adapter.handle(key,"products",{revision:0,data}),null);
  await adapter.handle(key,"invoices",{revision:1,data:{lines:[{id:0,qty:1}],gst:18}});
  const bill = (await adapter.handle(key)).store.invoices[0];
  assert.equal(bill.totalPaise,11800);
  assert.equal(bill.seller.name,"Retail");
  const read = adapter.prepare("SELECT name FROM stores WHERE name=? AND revision=?");
  assert.equal((await read.get(key,2)).name,key);
});
