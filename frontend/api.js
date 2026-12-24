const mode = localStorage.swMode === "My store" ? "My store" : "Demo store";
const endpoint = mode === "My store" ? "/api/store" : "/api/demo";
let business = "", db = { products: [], sales: [] },
  revision = 0;
async function request(action = "", data) {
  const options = action
    ? {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Business": business },
        body: JSON.stringify({ revision, data }),
      }
    : { headers: business ? { "X-Business": business } : {} };
  const response = await fetch(
    endpoint + (action ? "/" + action : ""),
    options,
  );
  const result = await response.json();
  if (result.blocked) {
    document.body.classList.add("signedOut");
    $("content").innerHTML = '<section class=login><h1>Access paused</h1><p>' +
      esc(result.error) + '</p>' + btn("Sign out","signOut()") + '</section>';
    if (action) location.reload();
    return false;
  }
  if (response.status === 401) {
    if (business) location.reload();
    else showAccount("login", result.localOwner);
    return false;
  }
  if (!response.ok)
    throw Error(
      result.error || "Unable to load inventory. Refresh and try again.",
    );
  if (result.role) {
    const {role,team,accounts,subscription,staffName} = result;
    access = {role,team,accounts,subscription,staffName,unprotected:result.unprotected};
  }
  if (action === "staff") return result;
  business = result.business;
  if (access.role === "Admin") return true;
  db = result.store;
  revision = result.revision;
  return true;
}
