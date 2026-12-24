const cart = new Map();
let billPhone = "", billCustomer = "", savingBill = false, openedBill = null;
const linePaise = (p) => Math.round(p.price * 100) * p.qty;
let terms = {};
const rupees = n => money(n / 100);
const received = b => sum(b.payments || [], p => p.amountPaise);
const balance = b => b.totalPaise - received(b);
const statusOf = b => !b.payments ? "Untracked" : !balance(b) ? "Paid" :
  received(b) ? "Partially paid" : "Unpaid";
const methods = ["Cash", "UPI", "Card", "Bank transfer", "Other"];

function breakdown(b) {
  const row = (name, value) => `<div class=row><span>${name}</span><b>${rupees(value)}</b></div>`;
  const half = Math.floor(b.taxPaise / 2);
  return `<div class=breakdown>${b.subtotal == null ? "" :
    row("Subtotal", b.subtotal) + row("Discount", -b.discountPaise || 0) +
    row("After discount", b.taxable) +
    (b.taxType === "IGST" ? row("IGST " + b.gst + "%", b.taxPaise) :
      row("CGST " + b.gst/2 + "%", half) + row("SGST " + b.gst/2 + "%", b.taxPaise-half))}
    ${row("Total", b.totalPaise)}
    ${b.payments ? row("Received", received(b)) + row("Balance due", balance(b)) : ""}
    </div>`;
}

function previewBill() {
  try {
    const subtotal = sum([...cart], ([id, qty]) => linePaise({...product(id), qty}));
    const totals = invoiceTotals(subtotal, terms);
    const amountPaise = Math.round(Number(terms.amount || 0)*100);
    if (amountPaise > totals.totalPaise) throw Error("Payment exceeds invoice total.");
    return breakdown({...totals, payments: [{amountPaise}]});
  } catch (e) {
    return '<p class=loss>' + esc(e.message) + '</p>';
  }
}

function changeTerms(input) {
  terms[input.name] = input.value || "0";
  $("billPreview").innerHTML = previewBill();
}

function paymentForm(b) {
  if (!balance(b)) return "";
  return `<form class=billAdd onsubmit="event.preventDefault();takePayment(this)">
    <label>Amount received (₹)<input name=amount type=number min=.01 step=.01 max="${balance(b)/100}" required></label>
    <label>Method<select name=method>${options(methods, "Cash")}</select></label>
    <button class=primary ${savingBill ? "disabled" : ""}>Record payment</button>
    </form><p role=alert class=loss id=billError></p>`;
}

async function takePayment(form) {
  if (savingBill) return;
  const invoice = openedBill.invoice;
  savingBill = true;
  form.querySelector("button").disabled = true;
  try {
    await request("payments", { invoice, ...Object.fromEntries(new FormData(form)) });
    if (openedBill?.invoice === invoice)
      openedBill = db.invoices.find(b => b.invoice === invoice);
    savingBill = false;
    render();
  } catch (error) {
    savingBill = false;
    form.querySelector("button").disabled = false;
    if ($("billError")) $("billError").textContent = error.message;
    else alert(error.message);
  }
}

function invoiceView(bill) {
  const seller = bill.seller;
  return (seller ? `<h1>${esc(seller.name)}</h1><p>${[seller.address, seller.phone,
    seller.gstin && "GSTIN " + seller.gstin].filter(Boolean).map(esc).join(" &middot; ")}</p><br>` : "") +
    `<div class=row><h2>${esc(bill.invoice)}</h2><b>${bill.date}</b></div>
    <p>${esc(mode)} &middot; Billed to ${esc(bill.customer)} ${esc(bill.phone || "")}</p>
    ${table(["Product", "Barcode", "Qty", "Unit price", "Amount"],
      bill.lines.map(p => [esc(p.name), esc(p.code), p.qty, money(p.price), money(linePaise(p)/100)]))}
    ${breakdown(bill)}
    <h2>Payments &middot; ${statusOf(bill)}</h2>
    ${bill.recordedBy ? "<p>Invoice created by "+esc(bill.recordedBy)+"</p>" : ""}
    ${bill.payments?.length ? table(["Received on", "Method", "Amount", "Recorded by"],
      bill.payments.map(p => [p.date, esc(p.method), rupees(p.amountPaise), esc(p.recordedBy || "-")])) :
      bill.payments ? "" : "<p>Older invoice. Check previous receipts before recording payments.</p>"}`;
}

function printBill() {
  $("paper").innerHTML = invoiceView(openedBill);
  window.print();
}

function billing() {
  const bills = db.invoices || [];
  if (openedBill) return invoiceView(openedBill) + (access.role === "Viewer" ? "" : paymentForm(openedBill)) +
    `<div class=actions>${btn("Back to billing", "openedBill=null;render()")}
    ${btn("Print / Save PDF", "printBill()", "primary")}</div>`;
  const lines = Array.from(cart, ([id, qty]) => ({ ...product(id), qty }));
  const available = items.filter(p => p.stock > (cart.get(p.id) || 0));
  return `<fieldset class=bill ${access.role === "Viewer" ? "hidden disabled" : ""} ${savingBill ? "disabled" : ""}>
    <h2>New invoice</h2>
    <label>Customer name (optional)
      <input maxlength=150 placeholder="Walk-in customer" value="${esc(billCustomer)}" oninput="billCustomer=this.value">
    </label>
    <label>Customer phone (optional)<input type=tel maxlength=24 placeholder="Link bills by phone" value="${esc(billPhone)}" oninput="billPhone=this.value"></label>
    ${available.length ? `<form class=billAdd onsubmit="event.preventDefault();addBillItem()">
      <label>Product<select id=billProduct onchange="setBillLimit()">
      ${available.map(p => `<option value="${p.id}">${esc(p.name)} (${esc(p.code)}) &middot; ${money(p.price)} &middot; ${p.stock-(cart.get(p.id)||0)} available</option>`).join("")}
      </select></label>
      <label>Quantity<input id=billQty type=number required min=1 value=1 max="${available[0].stock-(cart.get(available[0].id)||0)}"></label>
      <button>Add item</button></form>` : "<p>No more stock available to add.</p>"}
    ${lines.length ? table(["Product", "Qty", "Unit price", "Amount", ""],
      lines.map(p => [esc(p.name), p.qty, money(p.price), money(linePaise(p)/100),
        btn("Remove", "cart.delete("+p.id+");render()")])) : ""}
    <form onsubmit="event.preventDefault();saveBill()" oninput="changeTerms(event.target)">
    <p>Prices exclude GST. One rate applies to the whole invoice after discount.</p>
    <div class=billFields>
    <label>Discount<input type=number min=0 step=.01 name=discount placeholder=0 value="${esc(terms.discount || "")}"></label>
    <label>Discount type<select name=discountType>${options(["%", "INR"], terms.discountType)}</select></label>
    <label>GST (%)<input type=number min=0 max=100 step=.01 name=gst placeholder=0 value="${esc(terms.gst || "")}"></label>
    <label>GST type<select name=taxType>${options(["CGST + SGST", "IGST"], terms.taxType)}</select></label>
    <label>Received now (₹)<input type=number min=0 step=.01 name=amount placeholder=0 value="${esc(terms.amount || "")}"></label>
    <label>Payment method<select name=method>${options(methods, terms.method)}</select></label>
    </div>
    <div id=billPreview aria-live=polite>${previewBill()}</div>
    <div class=billTotal><button class=primary ${lines.length ? "" : "disabled"}>${savingBill ? "Saving..." : "Save invoice"}</button></div></form>
    <p>Saving records the sale and deducts stock.</p>
    <div class=loss role=alert id=billError></div></fieldset>
    <h2>Invoice history</h2>
    <p>Outstanding on tracked invoices: ${rupees(sum(bills.filter(b => b.payments), balance))}</p>
    ${bills.length ? table(["Invoice", "Date", "Customer", "Total", "Status", "Due", ""],
      bills.map((b,i) => [esc(b.invoice), b.date, esc(b.customer), money(b.totalPaise/100),
        statusOf(b), b.payments ? rupees(balance(b)) : "—",
        btn("View / Print", "openedBill=db.invoices["+i+"];render();window.scrollTo(0,0)")])) : "<p>No invoices yet.</p>"}`;
}

function setBillLimit() {
  const p = product($("billProduct").value);
  $("billQty").max = p.stock - (cart.get(p.id) || 0);
}

function addBillItem() {
  const id = Number($("billProduct").value);
  cart.set(id, (cart.get(id) || 0) + Number($("billQty").value));
  render();
  $("billProduct")?.focus();
}

async function saveBill() {
  if (savingBill || !cart.size) return;
  savingBill = true;
  render();
  try {
    await request("invoices", {
      method: "Cash", ...terms,
      customer: billCustomer.trim(), phone: billPhone.trim(),
      lines: Array.from(cart, ([id, qty]) => ({ id, qty })),
    });
    openedBill = db.invoices[0];
    cart.clear();
    terms = {};
    billPhone = "";
    billCustomer = "";
  } catch (error) {
    savingBill = false;
    render();
    if ($("billError")) $("billError").textContent = error.message;
    else alert(error.message);
    return;
  }
  savingBill = false;
  render();
  if (page === 7) window.scrollTo(0, 0);
}
