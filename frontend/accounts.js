async function accountRequest(action, data = {}) {
  const response = await fetch("/auth/" + action, {
    method: "POST", headers: {"Content-Type":"application/json"},
    body: JSON.stringify(data),
  });
  if (!response.ok) throw Error((await response.json()).error);
  localStorage.swAccountChanged = String(Date.now());
}

if (typeof window.addEventListener === "function")
  window.addEventListener("storage", event => {
    if (event.key === "swAccountChanged") location.reload();
  });

async function signOut() {
  try {
    await accountRequest("logout");
    localStorage.removeItem("swMode");
    location.reload();
  } catch (error) { alert(error.message); }
}

function showAccount(action, localOwner = false) {
  const codeLogin = action === "access";
  const register = action === "register", owner = action === "owner";
  const link = (label, next) => btn(label, "showAccount('" + next + "'," + !!localOwner + ")");
  document.body.classList.add("signedOut");
  $("content").innerHTML = `<section class=login>
    <strong>Stockwise</strong>
    <h1>${codeLogin ? "Staff or admin sign-in" : register ? "Create a business" : owner ? "Original store" : "Sign in"}</h1>
    <p>${owner ? "Access the store and demo from before account registration." :
      register ? "Start with your own inventory and billing records." : "Manage your inventory, sales and invoices."}</p>
    <form id=account>
      ${register ? '<label>Business name<input name=name maxlength=100 autocomplete=organization required></label>' : ""}
      ${owner || codeLogin ? "" : '<label>Email<input type=email name=email maxlength=254 autocomplete=username required></label>'}
      ${owner && localOwner ? "<p>This local store has no password configured.</p>" :
      `<label>${codeLogin ? "Access code" : "Password"}${register ? " (12 or more characters)" : ""}<input type=password name=password required
        minlength=${register ? 12 : 1} maxlength=256 autocomplete=${register ? "new-password" : "current-password"}></label>`}
      <p role=alert id=accountError class=loss></p>
      <button class=primary>${register ? "Create account" : owner ? "Open original store" : "Sign in"}</button>
    </form>
    ${register || owner || codeLogin ? link("Back to sign in", "login") :
      link("Create a business", "register") + link("Staff or admin sign-in","access") + link("Access original store", "owner")}
  </section>`;
  $("account").onsubmit = async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    try {
      await accountRequest(action, Object.fromEntries(new FormData(event.currentTarget)));
      localStorage.swMode = "My store";
      location.reload();
    } catch (error) {
      $("accountError").textContent = error.message;
      button.disabled = false;
    }
  };
}

function editProfile() {
  const profile = db.profile || {};
  modal("Business profile", "<p>Shown on new invoices for this store.</p>" +
    [["name","Business name"],["address","Address"],["phone","Phone"],["gstin","GSTIN"]]
      .map(([key,title]) => `<label>${title}<input name="${key}" value="${esc(profile[key] || "")}"
        maxlength="${key === "gstin" ? 15 : 150}" ${key === "name" ? "required" : ""}></label>`).join(""),
    data => request("profile", data));
}
