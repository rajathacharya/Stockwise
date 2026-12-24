let access = {role:"Owner", team:[]};
let ledgerFilter = "";
function ledger() {
  const groups = new Map();
  for (const b of db.invoices || []) {
    const key = b.phone || (b.customer === "Walk-in customer" ? b.invoice : b.customer.toLowerCase());
    const identity = (b.phone ? "phone:" : b.customer === "Walk-in customer" ? "walk:" : "name:") + key;
    if (!groups.has(identity)) groups.set(identity, []);
    groups.get(identity).push(b);
  }
  const rows = [...groups.values()].map(bills => {
    const tracked = bills.filter(b => b.payments);
    return {bills, due:sum(tracked,balance), paid:sum(tracked,received), untracked:bills.length-tracked.length};
  }).sort((a,b)=>b.due-a.due);
  return `<div class=row><h2>${rows.length} customer records</h2>
    <b>Outstanding ${rupees(sum(rows,r=>r.due))}</b></div>
    <p>Grouped by phone, or by name when no phone is saved. Walk-ins stay separate. Untracked bills are excluded from balances.</p>
    <label>Find a customer or invoice<input type=search value="${esc(ledgerFilter)}" oninput="filterLedger(this.value)" placeholder="Name, phone or invoice number"></label>
    <div id=customerList>${rows.map(({bills,due,paid,untracked})=>{
      const b = bills[0];
      const search = bills.map(x=>[x.customer,x.phone,x.invoice].join(" ")).join(" ").toLowerCase();
      return `<details class=customer data-query="${esc(search)}" ${search.includes(ledgerFilter)?"":"hidden"}>
        <summary><b>${esc(b.customer)}</b> ${esc(b.phone || "")}
        <span>${bills.length} bills &middot; Received ${rupees(paid)} &middot; <b>Due ${rupees(due)}</b>
        ${untracked ? " &middot; "+untracked+" untracked" : ""}</span></summary>
        ${table(["Date","Invoice","Total","Received","Due",""],bills.map(x=>[
          x.date,esc(x.invoice),rupees(x.totalPaise),x.payments?rupees(received(x)):"Untracked",
          x.payments?rupees(balance(x)):"&mdash;",btn("Open invoice","openedBill=db.invoices["+db.invoices.indexOf(x)+"];go(7)")]))}
        </details>`;
    }).join("") || "<p>Save an invoice in Billing to start the ledger.</p>"}</div>`;
}
function filterLedger(value) {
  ledgerFilter = value.toLowerCase();
  for (const item of $("customerList").children)
    item.hidden = !(item.dataset.query || "").includes(ledgerFilter);
}

function teamPage() {
  const s = access.subscription;
  if (!s) return "";
  return `<div class=row><h2>${s.plan} &middot; ${s.status}</h2>
    <b>${access.team.length} of ${s.limit} staff seats used</b></div>
    <p>${s.until ? "Valid through "+s.until : "No expiry set"} &middot; Staff have access to both your live and demo stores.</p>
    <p>Cashiers can view invoices and customers, issue bills and take payments. Viewers can read all business reports, including costs and profit.</p>
    <br>${access.unprotected ? "Create a registered business or set STORE_PASSWORD on the original store before adding staff." :
      access.team.length < s.limit ? btn("Add staff member","addStaff()","primary") : "All staff seats are in use."}
    ${table(["Name","Role","Access"],access.team.map((p,i)=>[esc(p.name),p.role,btn("Revoke","removeStaff("+i+")")]))}`;
}
function addStaff() {
  modal("Add staff member",field("Name","name","","text","maxlength=80")+
    '<label>Role<select name=role><option>Cashier</option><option>Viewer</option></select></label>',
    async data=>{
      const result = await request("staff",{...data,revision:access.subscription.revision});
      if (result?.code) setTimeout(()=>showCode(result.code),0);
    },"Create access code");
}
function showCode(code) {
  $("form").innerHTML = `<h2 id=title>Staff access code</h2>
    <p>Share privately with this person. This reusable code is shown only once. Use Staff or admin sign-in to enter it.</p>
    <label>Access code<textarea readonly rows=5 onclick="this.select()">${esc(code)}</textarea></label>
    ${btn("Done","box.close();document.getElementById('form').replaceChildren()","primary")}`;
  $("form").onsubmit = event=>event.preventDefault();
  $("box").showModal();
}
function removeStaff(i) {
  const member = access.team[i];
  modal("Revoke access","<p>Remove "+esc(member.name)+" and invalidate their access code?</p>",
    ()=>request("staff",{remove:member.id,revision:access.subscription.revision}),"Revoke");
}

function adminPage() {
  const rows = access.accounts;
  $("nav").innerHTML = "";
  $("bottom").innerHTML = btn("Sign out","signOut()");
  $("search").hidden = true;
  $("tools").innerHTML = btn("Refresh","location.reload()");
  $("content").innerHTML = `<h1>Business administration</h1>
    <p>Manual subscriptions for registered businesses. Plan changes do not charge customers.</p><br>
    <section><div class=row><h2>${rows.length} businesses</h2>
    <b>${rows.filter(r=>r.status==="Active").length} active</b></div>
    ${table(["Business","Owner email","Plan","Staff","Valid through","Status",""],
      rows.map((r,i)=>[esc(r.name),esc(r.email),r.plan,r.members+" / "+r.limit,r.until || "No expiry",
        r.status,btn("Manage","changePlan("+i+")")]))}</section>`;
}
function changePlan(i) {
  const r = access.accounts[i];
  modal("Manage subscription",`<p>${esc(r.name)} &middot; ${esc(r.email)}</p>
    <label>Plan<select name=plan>${options(["Starter","Business","Premium"],r.plan)}</select></label>
    <p>Starter includes 1 staff seat, Business 5 and Premium 15.</p>
    <label>Valid through (optional)<input name=until type=date value="${r.until}"></label>
    <label>Access<select name=status>${options(["Enabled","Suspended"],r.status)}</select></label>`,
    data=>request("subscription",{id:r.id,revision:r.revision,plan:data.plan,until:data.until,suspended:data.status==="Suspended"}));
}
