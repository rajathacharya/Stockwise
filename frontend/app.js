const $ = (id) => document.getElementById(id),
  esc = (x) =>
    String(x)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
const paths = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5M12 12v10M8 5l9 5",
  "M3 5h18v15H3z M3 10h18M7 15h4",
  "M2 18l7-8 5 4 8-10M15 4h7v7",
  "M2 17V5h12v12H8M14 9h4l4 5v3h-2M14 17h2M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  "M4 3h16v18H4zM8 16v-3m4 3V7m4 9v-6",
  "M12 3L2 21h20zM12 10v4m0 3v.2",
  "M3 7V3h4m10 0h4v4M3 17v4h4m10 0h4v-4M6 8v8m4-8v8m3-8v8m5-8v8",
  "M12 4v16M4 12h16",
  "M12 2v13m-5-5 5 5 5-5M4 15v6h16v-6",
  "M3 10h18l-2-7H5zM5 10v11h14V10M9 21v-7h6v7",
  "M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6",
  "M16 21v-2a5 5 0 0 0-5-5H8a5 5 0 0 0-5 5v2M9 3a4 4 0 1 0 .01 0M17 5a4 4 0 0 1 0 7m1 3q4 0 4 6",
  "M4 4h16v16H4zM8 9h8M8 14h5",
];
const icon = (i) =>
  `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[i]}"/></svg>`;
const pages = [
    "Dashboard",
    "Inventory",
    "Sales",
    "Demand forecast",
    "Suppliers",
    "Reports",
    "Stock alerts",
    "Billing",
    "Customers",
    "Team & plan",
  ],
  states = ["In stock", "Low stock", "Out of stock", "Dead stock"],
  colors = ["#168263", "#e99a25", "#e56854", "#8994aa"];
const money = (n) =>
    "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 }),
  sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
function date(d = 0) {
  let t = new Date();
  t.setDate(t.getDate() - d);
  return [t.getFullYear(), t.getMonth() + 1, t.getDate()]
    .map((x) => String(x).padStart(2, "0"))
    .join("-");
}
let page = 0,
  filter = "",
  days = 30,
  period = 30,
  selected = "",
  items,
  historyRows,
  stream;
const salesValue = (s) => s.netPaise == null ? s.qty * s.price : s.netPaise / 100,
  profit = (s) => salesValue(s) - s.qty * s.cost;
function calculate() {
  historyRows = db.sales.slice().sort((a, b) => b.date.localeCompare(a.date));
  const start = date(29),
    cut = date(90);
  items = db.products.map((p) => {
    let list = historyRows.filter((s) => s.id === p.id),
      recent = list.filter((s) => s.date >= start),
      demand = Math.round((sum(recent, (s) => s.qty) * days) / 30),
      dead = p.stock && (list[0]?.date || p.created) <= cut;
    return {
      ...p,
      demand,
      buy: Math.max(0, demand - p.stock),
      gain: sum(recent, profit),
      state: !p.stock ? 2 : dead ? 3 : p.stock <= p.min ? 1 : 0,
      last: list[0]?.date || "Never",
    };
  });
}
const btn = (t, fn, c = "") =>
  `<button type=button class="${c}" onclick="${fn}">${t}</button>`;
const options = (a, v) =>
  a
    .map(
      (x) =>
        `<option ${String(x) === String(v) ? "selected" : ""}>${esc(x)}</option>`,
    )
    .join("");
function go(i) {
  days = 30;
  page = i;
  filter = "";
  $("search").value = "";
  render();
  window.scrollTo(0, 0);
}
function table(head, rows) {
  return `<div class=scroll><table><thead><tr>${head.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("")}</tbody></table>${rows.length ? "" : "<p>No matching records.</p>"}</div>`;
}
function productTable(list) {
  return table(
    [
      "Product",
      "Current stock",
      days + "-day demand",
      "Suggested purchase",
      "Status",
      "30-day profit",
    ],
    list.map((p) => [
      access.role === "Owner" ? btn(esc(p.name), "edit(" + p.id + ")", "plain") : esc(p.name),
      p.stock,
      p.demand,
      p.buy ? '<b style="color:#11674c">+ ' + p.buy + " units</b>" : "0",
      `<span class=badge style="background:${colors[p.state]}20;color:${["#126043", "#905400", "#a33525", "#49546d"][p.state]}">${states[p.state]}</span>`,
      p.gain < 0 ? "<b class=loss>" + money(p.gain) + "</b>" : money(p.gain),
    ]),
  );
}

const product = (id) => items.find((p) => p.id === +id);
function picker(v, all = false) {
  return `<select name=id aria-label="Product" ${all ? 'onchange="selected=this.value;render()"' : ""}>${all ? '<option value="">All products</option>' : ""}${items.map((p) => `<option value="${p.id}" ${String(p.id) === String(v) ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>`;
}
function sales() {
  let list = historyRows.filter((s) => selected === "" || s.id == selected),
    months = Array.from({ length: 12 }, (_, i) => {
      let d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - 11 + i);
      let m = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"),
        a = list.filter((s) => s.date.startsWith(m));
      return [m, sum(a, (s) => s.qty), sum(a, salesValue), sum(a, profit)];
    });
  let max = Math.max(1, ...months.map((r) => r[1]));
  return (
    "<div class=row><h2>Seasonal sales · Last 12 months</h2>" +
    picker(selected, true) +
    "</div><p>Current month is partial.</p>" +
    table(
      ["Month", "Units sold", "Sales", "Gross profit"],
      months
        .reverse()
        .map(([d, n, r, g]) => [
          d,
          n +
            ' <span style="display:inline-block;background:#269371;height:9px;width:' +
            (n / max) * 100 +
            'px"></span>',
          money(r),
          money(g),
        ]),
    ) +
    "<br><h2>Sales history</h2>" +
    table(
      ["Date", "Product", "Units", "Sales", "Gross profit"],
      list.map((s) => [
        s.date,
        esc(product(s.id).name),
        s.qty,
        money(salesValue(s)),
        money(profit(s)),
      ]),
    )
  );
}
function render() {
  if (access.role === "Admin") return adminPage();
  const owner = access.role === "Owner", cashier = access.role === "Cashier";
  if (cashier && ![7,8].includes(page)) page = 7;
  $("search").hidden = cashier;
  calculate();
  $("nav").innerHTML = pages
    .map((n, i) => (i === 9 && !owner) || (cashier && ![7,8].includes(i)) ? "" :
      btn(
        icon(i === 7 ? 11 : i === 8 ? 12 : i === 9 ? 13 : i) +
          n +
          (i === 6 ? " (" + items.filter((p) => p.state).length + ")" : ""),
        "go(" + i + ")",
        page === i ? "active" : "",
      ),
    )
    .join("");
  $("bottom").innerHTML = btn(icon(10) + mode + " ⇄", "switchStore()") +
    (owner ? btn(esc(db.profile?.name || "Business profile"), "editProfile()", "businessName") :
      "<p>"+esc(access.staffName)+" &middot; "+access.role+"</p>") +
    btn("Sign out", "signOut()");
  $("tools").innerHTML = !owner ? "" :
    btn(icon(7) + " Scan barcode", "scan()") +
    btn(icon(8) + " Record sale", "sale()", "primary");
  let list = items.filter(
    (p) =>
      (page !== 6 || p.state) &&
      (!filter || states[p.state] === filter) &&
      [p.name, p.code].some((t) =>
        t.toLowerCase().includes($("search").value.toLowerCase()),
      ),
  );
  let body = "";
  if (page === 1 || page === 6)
    body =
      `<div class=row><h2>${list.length} products</h2><select aria-label="Stock status" onchange="filter=this.selectedIndex?this.value:'';render()">${options(["All statuses", ...states.slice(page === 6 ? 1 : 0)], filter)}</select></div><p>Select a product to update stock, prices or its alert threshold.</p>` +
      productTable(list);
  if (page === 2) body = sales();
  if (page === 7) body = billing();
  if (page === 8) body = ledger();
  if (page === 9) body = teamPage();
  if (page === 3)
    body =
      '<div class=row><h2>Purchase plan</h2><select aria-label="Forecast horizon" onchange="days=parseInt(this.value);render()">' +
      options(["7 days", "30 days", "60 days", "90 days"], days + " days") +
      "</select></div><p>Average daily units sold over the last 30 days × forecast days, rounded to whole units. Purchase only the shortfall. New items may be underestimated.</p>" +
      productTable(items);
  if (page === 4)
    body =
      "<h2>Supplier price comparison</h2><p>Lowest unit quote first. Select a product to add or update quotes.</p>" +
      table(
        ["Product", "Supplier quotes", "Best price", "Suggested cost"],
        items.map((p) => {
          let q = p.quotes.slice().sort((a, b) => a[1] - b[1]);
          return [
            owner ? btn(esc(p.name), "quote(" + p.id + ")", "plain") : esc(p.name),
            q.map(([n, c]) => esc(n) + " · " + money(c)).join("<br>"),
            q.length ? money(q[0][1]) : "—",
            q.length ? money(q[0][1] * p.buy) : "—",
          ];
        }),
      );
  if (page === 5)
    body =
      "<h2>Inventory and sales report</h2><p>Includes current stock, 30-day forecast, product profits and sales history.</p><br>" +
      btn("Print / Save PDF", "pdf()") +
      " " +
      btn("Excel XML", "excel()", "primary") +
      productTable(items);
  $("content").innerHTML =
    `<div class=row style="margin-bottom:20px"><div><h1>${pages[page]}</h1><p>${[esc(mode) + " · " + new Date().toLocaleDateString("en-GB", { dateStyle: "full" }), "Manage your products and stock levels", "Track revenue and gross profit", "Plan your next order", "Compare purchase costs", "Export your business data", "Low, empty or unsold for 90 days", "Create and print customer invoices","Review invoices, receipts and balances","Manage staff access and subscription details"][page]}</p></div><div class=actions>${page === 5 || cashier || page >= 8 ? "" : btn(icon(9) + " Export", "go(5)")}${!owner || page >= 8 ? "" : btn(icon(8) + " Add product", "edit()", "primary")}</div></div>` +
    (page ? "<section>" + body + "</section>" : dashboard());
}
$("search").oninput = () => {
  days = 30;
  page = 1;
  filter = "";
  render();
};

request()
  .then(ok => { if (ok) render(); })
  .catch((err) => ($("content").textContent = err.message));
