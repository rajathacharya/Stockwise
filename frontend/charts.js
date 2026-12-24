function chart(data, labels) {
  let top = Math.ceil(Math.max(1, ...data.flat()) / 4 / 100) * 100 * 4;
  let low = Math.min(0, ...data.flat());
  let x = (i) => 55 + (i * 530) / (labels.length - 1),
    y = (n) => 196 - (180 * (n - low)) / (top - low);
  return (
    `<svg viewBox="0 0 610 228" width="100%" style="margin-top:16px" role="img" aria-label="Revenue and gross profit in rupees"><defs><linearGradient id=shade x2="0" y2="1"><stop stop-color="#26ab80" stop-opacity=".22"/><stop offset="1" stop-color="#26ab80" stop-opacity="0"/></linearGradient></defs>` +
    [0, 1, 2, 3, 4]
      .map(
        (i) =>
          `<path d="M55 ${196 - i * 45}h530" stroke="#dce5e0" stroke-dasharray="4 4"/><text x="0" y="${200 - i * 45}" fill="#65756f" font-size="12">${Math.round(low + ((top - low) * i) / 4).toLocaleString("en", { notation: "compact", maximumFractionDigits: 1 })}</text>`,
      )
      .join("") +
    data
      .map((a, k) => {
        let d = "M" + a.map((n, i) => x(i) + " " + y(n)).join(" L");
        return (
          (!k ? `<path d="${d} L585 196H55Z" fill="url(#shade)"/>` : "") +
          `<path d="${d}" stroke="${k ? "#e8a239" : "#128061"}" stroke-linejoin="round" stroke-width="3" fill="none"/>`
        );
      })
      .join("") +
    labels
      .map(
        (l, i) =>
          `<rect x="${x(i) - 10}" width="20" height="200" fill="transparent"><title>${l} · ${money(data[0][i])} sales · ${money(data[1][i])} gross profit</title></rect>${i % Math.ceil(labels.length / 7) ? "" : '<text text-anchor="middle" font-size="12" fill="#65756f" x="' + x(i) + '" y="220">' + l + "</text>"}`,
      )
      .join("") +
    "</svg>"
  );
}
function dashboard() {
  let dates = Array.from({ length: period }, (_, i) => date(period - i - 1)),
    groups = dates.map((d) => historyRows.filter((s) => s.date === d)),
    data = [salesValue, profit].map((f) => groups.map((g) => sum(g, f))),
    total = sum(data[0], Number),
    gain = sum(data[1], Number),
    counts = states.map((_, i) => items.filter((p) => p.state === i).length),
    pos = 0;
  let stops = counts
    .map((n, i) => {
      let a = pos;
      pos += (100 * n) / (items.length || 1);
      return colors[i] + " " + a + "% " + pos + "%";
    })
    .join(",");
  return (
    "<div class=grid>" +
    [
      [
        "Total sales",
        money(total),
        2,
        sum(groups.flat(), (s) => s.qty) + " units sold",
        "#167556",
      ],
      [
        "Gross profit",
        money(gain),
        3,
        total ? ((100 * gain) / total).toFixed(1) + "% margin" : "No revenue",
        "#4374be",
      ],
      [
        "Inventory value",
        money(sum(items, (p) => p.stock * p.cost)),
        1,
        sum(items, (p) => p.stock) + " units on hand",
        "#805ab6",
      ],
      [
        "Stock alerts",
        items.length - counts[0],
        6,
        counts[1] + " low · " + counts[2] + " out · " + counts[3] + " dead",
        "#c67614",
      ],
    ]
      .map(
        ([t, v, i, n, c], j) =>
          `<section class=metric><span class=tile style="background:${c}15;color:${c}">${icon(i)}</span>${t}<b>${v}</b><small>${n}</small>${j < 2 ? '<svg class=spark viewBox="0 0 100 38"><polyline points="' + data[j].map((v, k) => (k * 100) / (period - 1) + "," + (19 - (17 * v) / Math.max(1, ...data[j].map(Math.abs)))).join(" ") + '" stroke="' + c + '" fill="none" stroke-width="2"/></svg>' : ""}</section>`,
      )
      .join("") +
    `</div><div class=charts><section><div class=row><h2>Sales overview</h2><select aria-label="Sales period" onchange="period=parseInt(this.value);render()">${options(["7 days", "14 days", "30 days"], period + " days")}</select></div><p><span class=dot style="background:#128061"></span>Sales　 <span class=dot style="background:#e8a239"></span>Gross profit</p>${chart(
      data,
      dates.map((d) =>
        new Date(d + "T12:00").toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
        }),
      ),
    )}</section><section><div class=row><h2>Stock health</h2>${btn("View alerts →", "go(6)", "plain")}</div><div class=ring style="background:${items.length ? "conic-gradient(" + stops + ")" : "#eee"}"><div><b>${items.length}</b><small>Products</small></div></div>${states.map((s, i) => `<div class=legend><span><i class=dot style="background:${colors[i]}"></i>${s}</span><b>${counts[i]}</b></div>`).join("")}</section></div><section><div class=row><h2>Purchase recommendations</h2>${btn("View forecast →", "go(3)", "plain")}</div>${productTable(items.filter((p) => p.buy).sort((a, b) => b.buy - a.buy))}</section>`
  );
}
