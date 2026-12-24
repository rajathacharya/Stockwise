function reports() {
  return [
    [
      "Inventory",
      [
        "Product",
        "SKU",
        "Stock",
        "Cost INR",
        "Price INR",
        "30d demand",
        "Buy",
        "Status",
        "30d profit INR",
      ],
      items.map((p) => [
        p.name,
        p.code,
        p.stock,
        p.cost,
        p.price,
        p.demand,
        p.buy,
        states[p.state],
        +p.gain.toFixed(2),
      ]),
    ],
    [
      "Sales",
      ["Date", "Product", "Quantity", "Revenue INR", "Gross profit INR"],
      historyRows.map((s) => [
        s.date,
        product(s.id).name,
        s.qty,
        +salesValue(s).toFixed(2),
        +profit(s).toFixed(2),
      ]),
    ],
  ];
}
function pdf() {
  $("paper").innerHTML =
    "<h1>Stockwise · " +
    mode +
    " · " +
    date() +
    "</h1>" +
    reports()
      .map(
        ([n, h, r]) =>
          "<h2>" +
          n +
          "</h2>" +
          table(
            h,
            r.map((a) => a.map(esc)),
          ),
      )
      .join("");
  window.print();
}
function excel() {
  let xml =
    '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
    reports()
      .map(
        ([n, h, r]) =>
          '<Worksheet ss:Name="' +
          n +
          '"><Table>' +
          [h, ...r]
            .map(
              (row) =>
                "<Row>" +
                row
                  .map(
                    (v) =>
                      '<Cell><Data ss:Type="' +
                      (typeof v === "number" ? "Number" : "String") +
                      '">' +
                      esc(v) +
                      "</Data></Cell>",
                  )
                  .join("") +
                "</Row>",
            )
            .join("") +
          "</Table></Worksheet>",
      )
      .join("") +
    "</Workbook>";
  let a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([xml], { type: "application/xml" }));
  a.download = "Stockwise-" + date() + ".xml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
