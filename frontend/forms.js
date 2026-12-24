const field = (label, name, value = "", type = "text", attrs = "") =>
  `<label>${label}<input required name="${name}" type="${type}" value="${esc(value)}" ${type === "number" ? "min=0" : ""} ${attrs}></label>`;
function modal(title, body, submit, action = "Save") {
  $("form").innerHTML =
    "<div class=row><h2 id=title>" +
    title +
    "</h2>" +
    btn("Close", "box.close()", "plain") +
    "</div>" +
    body +
    "<p role=alert id=error></p><br><button class=primary>" +
    action +
    "</button>";
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    let data = Object.fromEntries(new FormData(e.target));
    for (let k in data)
      if (!(data[k] = data[k].trim()) && e.target.elements.namedItem(k)?.required)
        return ($("error").textContent = "Enter a value in every field.");
    const button = e.target.querySelector(".primary");
    if (button.disabled) return;
    button.disabled = true;
    try {
      await submit(data);
    } catch (err) {
      $("error").textContent = err.message;
      return;
    } finally {
      button.disabled = false;
    }
    $("box").close();
    render();
  };
  $("box").showModal();
}
function switchStore() {
  let next = mode === "Demo store" ? "My store" : "Demo store";
  modal(
    "Switch store",
    "<p>The demo and personal stores are saved separately on this server.</p>",
    () => {
      localStorage.swMode = next;
      location.reload();
    },
    "Open " + next,
  );
}
function edit(id, code = "") {
  let p = product(id) || {
    name: "",
    code,
    stock: 0,
    cost: 0,
    price: 0,
    min: 5,
    quotes: [],
    created: date(),
    id: Date.now(),
  };
  modal(
    id === undefined ? "Add product" : "Edit product",
    field("Product name", "name", p.name) +
      field("Barcode or SKU", "code", p.code) +
      field("Current stock", "stock", p.stock, "number") +
      field("Unit cost (₹)", "cost", p.cost, "number", "step=.01") +
      field("Selling price (₹)", "price", p.price, "number", "step=.01") +
      field("Low-stock threshold", "min", p.min, "number") +
      "<p>Last sale · " +
      (p.last || "Never") +
      "</p>",
    async (d) => {
      await request("products", { ...d, id });
      days = 30;
      page = 1;
      filter = "";
      $("search").value = "";
    },
  );
}
function sale(id = items[0]?.id) {
  if (!items.length) return edit();
  modal(
    "Record sale",
    "<label>Product" +
      picker(id) +
      "</label>" +
      field("Units sold", "qty", 1, "number", "step=1") +
      field(
        "Unit selling price (₹)",
        "price",
        product(id).price,
        "number",
        "step=.01",
      ) +
      field("Sale date", "date", date(), "date", "max=" + date()) +
      '<label><input style="display:inline;width:auto" type=checkbox name=past> Historical sale already deducted from stock</label>',
    async (d) => {
      await request("sales", d);
      selected = "";
      page = 2;
    },
    "Record sale",
  );
  $("form").elements.id.onchange = (e) =>
    ($("form").elements.price.value = product(e.target.value).price);
}
function quote(id) {
  let p = product(id);
  modal(
    "Supplier quote",
    "<p>" +
      esc(p.name) +
      "</p>" +
      field("Supplier name", "supplier") +
      field("Unit cost (₹)", "cost", "", "number", "step=.01"),
    async (d) => {
      await request("quotes", { ...d, id });
    },
  );
}
document.getElementById("box").onclose = () => {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
};
function scan() {
  modal(
    "Scan barcode",
    field("Use a USB scanner or type a code", "code") +
      btn("Use camera", "camera()") +
      "<video playsinline muted></video>",
    (d) => {
      let p = items.find((x) => x.code === d.code);
      setTimeout(() => (p ? sale(p.id) : edit(undefined, d.code)), 50);
    },
    "Find product",
  );
}
async function camera() {
  let video = $("form").querySelector("video");
  try {
    let detector = new BarcodeDetector();
    if (stream) return;
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    if (!video.isConnected || !$("box").open) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
      return;
    }
    video.srcObject = stream;
    await video.play();
    while (video.isConnected && $("box").open) {
      let [hit] = await detector.detect(video);
      if (hit && video.isConnected && $("box").open) {
        $("form").elements.code.value = hit.rawValue;
        $("form").requestSubmit();
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  } catch {
    if (video.isConnected)
      $("error").textContent =
        "Camera scanning unavailable. Use a USB scanner or type the code.";
  }
}

