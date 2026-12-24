import { DatabaseSync } from "node:sqlite";
import { sample } from "./sample.js";
import "../frontend/pricing.js";
export class InputError extends Error {}
function check(ok, message = "Invalid input") {
  if (!ok) throw new InputError(message);
}
function text(value) {
  check(
    typeof value === "string" &&
      value.trim() &&
      value.length <= 150 &&
      !/[\x00-\x1f]/.test(value),
  );
  return value.trim();
}
function number(value, integer = false) {
  check(
    ["string", "number"].includes(typeof value) &&
      /^\d+(\.\d{1,2})?$/.test(String(value)),
  );
  const n = Number(value);
  check(n <= 100000000 && (!integer || Number.isInteger(n)));
  return n;
}
function recordPayment(bill, d) {
  check(bill, "Invoice not found.");
  const amountPaise = Math.round(number(d.amount) * 100);
  const payments = (bill.payments ??= []);
  const paid = payments.reduce((sum, p) => sum + p.amountPaise, 0);
  check(amountPaise > 0 && amountPaise <= bill.totalPaise - paid,
    "Enter a positive payment within the outstanding balance.");
  check(["Cash", "UPI", "Card", "Bank transfer", "Other"].includes(d.method),
    "Choose a payment method.");
  payments.push({ date: new Date().toLocaleDateString("sv-SE"), method: d.method, amountPaise,
    recordedBy:d.recordedBy });
}
function issueInvoice(store, d) {
  check(Array.isArray(d.lines) && d.lines.length, "Add a product first.");
  const customer = text(d.customer || "Walk-in customer");
  const date = new Date().toLocaleDateString("sv-SE");
  const phone = d.phone ? text(d.phone).replace(/[ ()-]/g,"") : "";
  check(!phone || /^\+?\d{7,15}$/.test(phone),"Enter a valid customer phone number.");
  const invoices = (store.invoices ??= []);
  const invoice = "INV-" + String(invoices.length + 1).padStart(5, "0");
  const seen = new Set();
  let totalPaise = 0;
  const lines = d.lines.map((line) => {
    const p = store.products.find((p) => p.id === line?.id);
    check(p && !seen.has(p.id), "Unknown or duplicate product.");
    seen.add(p.id);
    const qty = number(line.qty, true);
    check(qty > 0 && qty <= p.stock, "Invalid quantity for " + p.name + ".");
    const { id, price, cost, name, code } = p;
    totalPaise += Math.round(price * 100) * qty;
    check(totalPaise <= Number.MAX_SAFE_INTEGER / 2, "Invoice total is too large.");
    p.stock -= qty;
    store.sales.unshift({ id, date, qty, price, cost, invoice });
    return { id, name, code, price, qty };
  });
  let totals;
  try {
    totals = invoiceTotals(totalPaise, d);
  } catch (error) {
    throw new InputError(error.message);
  }
  // Allocate the discount by cumulative line value so rounded shares sum exactly.
  let gross = 0, allocated = 0;
  for (const [i, line] of lines.entries()) {
    gross += Math.round(line.price * 100) * line.qty;
    const cumulative = totalPaise ? Number(
      (BigInt(gross) * BigInt(totals.taxable) + BigInt(Math.floor(totalPaise / 2))) /
      BigInt(totalPaise)) : 0;
    store.sales[lines.length - 1 - i].netPaise = cumulative - allocated;
    allocated = cumulative;
  }
  const bill = { invoice, date, customer, phone, lines, ...totals, payments: [], seller: store.profile };
  bill.recordedBy = d.recordedBy;
  if (number(d.amount ?? 0)) recordPayment(bill, d);
  invoices.unshift(bill);
}
export function update(store, action, d) {
  check(d && typeof d === "object");
  if (action === "profile") {
    const gstin = d.gstin ? text(d.gstin).toUpperCase() : "";
    check(!gstin || /^[A-Z0-9]{15}$/.test(gstin), "GSTIN must have 15 letters or digits.");
    store.profile = { name: text(d.name), address: d.address ? text(d.address) : "",
      phone: d.phone ? text(d.phone) : "", gstin };
    return;
  }
  if (action === "invoices") return issueInvoice(store, d);
  if (action === "payments")
    return recordPayment(store.invoices?.find(b => b.invoice === d.invoice), d);
  const item = store.products.find((p) => p.id === Number(d.id));
  if (action === "products") {
    const code = text(d.code);
    check(
      !store.products.some((p) => p !== item && p.code === code),
      "Barcode already exists.",
    );
    check(item || d.id === undefined, "Unknown product.");
    const fields = {
      name: text(d.name),
      code,
      price: number(d.price),
      cost: number(d.cost),
      min: number(d.min, true),
      stock: number(d.stock, true),
    };
    if (item) Object.assign(item, fields);
    else
      store.products.push({
        ...fields,
        id: store.products.length,
        quotes: [],
        created: new Date().toLocaleDateString("sv-SE"),
      });
    return;
  }
  check(item, "Unknown product.");
  if (action === "sales") {
    const qty = number(d.qty, true);
    const historical = d.past === "on";
    check(
      qty > 0 && (historical || qty <= item.stock),
      "Invalid quantity. Available stock is " + item.stock + ".",
    );
    const date = text(d.date);
    check(
      /^\d{4}-\d\d-\d\d$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().startsWith(date) &&
        date <= new Date().toLocaleDateString("sv-SE"),
      "Invalid sale date.",
    );
    store.sales.unshift({
      id: item.id,
      date,
      qty,
      price: number(d.price),
      cost: item.cost,
    });
    if (!historical) item.stock -= qty;
  } else {
    const name = text(d.supplier);
    item.quotes = item.quotes.filter(
      ([n]) => n.toLowerCase() !== name.toLowerCase(),
    );
    item.quotes.push([name, number(d.cost)]);
  }
}
export function inventory(file) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS stores (name TEXT PRIMARY KEY, revision INTEGER, contents TEXT)",
  );
  const read = db.prepare("SELECT revision,contents FROM stores WHERE name=?");
  const insert = db.prepare("INSERT OR IGNORE INTO stores VALUES (?,0,?)");
  for (const name of ["demo", "store"])
    if (!read.get(name))
      insert.run(
        name,
        JSON.stringify(
          name === "demo" ? sample() : { products: [], sales: [] },
        ),
      );
  const save = db.prepare(
    "UPDATE stores SET contents=?,revision=revision+1 WHERE name=? AND revision=?",
  );
  return {
    close: () => db.close(),
    handle(name, action, body, businessName) {
      let row = read.get(name);
      if (!row && businessName) {
        const initial = name.endsWith(":demo") ? sample() : { products: [], sales: [] };
        initial.profile = { name: businessName };
        insert.run(name, JSON.stringify(initial));
        row = read.get(name);
      }
      const store = JSON.parse(row.contents);
      if (!action) return { store, revision: row.revision };
      if (body?.revision !== row.revision) return null;
      update(store, action, body.data);
      if (!save.run(JSON.stringify(store), name, row.revision).changes)
        return null;
      return { store, revision: row.revision + 1 };
    },
  };
}
