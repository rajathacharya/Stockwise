// Shared by the browser preview and server. Round only at paise boundaries.
globalThis.invoiceTotals = function (subtotal, fields) {
  const { discountType = "%", taxType = "CGST + SGST" } = fields;
  const parse = (v = 0) => {
    if (!["string", "number"].includes(typeof v) || !/^\d+(\.\d{1,2})?$/.test(String(v)))
      throw Error("Enter positive amounts or zero with up to two decimal places.");
    return Math.round(Number(v) * 100);
  };
  const discount = parse(fields.discount);
  const rate = parse(fields.gst);
  if (!["%", "INR"].includes(discountType) ||
      discount > (discountType === "%" ? 10000 : subtotal))
    throw Error("Discount cannot exceed the subtotal or 100%.");
  if (!["CGST + SGST", "IGST"].includes(taxType) || rate > 10000)
    throw Error("Choose a tax type and enter GST from 0 to 100%.");
  if (!Number.isSafeInteger(subtotal) || subtotal > 2e15)
    throw Error("Invoice total is too large.");
  const percent = (base, points) =>
    Number((BigInt(base) * BigInt(points) + 5000n) / 10000n);
  const discountPaise = discountType === "%" ? percent(subtotal, discount) : discount;
  const taxable = subtotal - discountPaise;
  const taxPaise = percent(taxable, rate);
  return { subtotal, discountPaise, taxable, taxType, gst: rate / 100,
    taxPaise, totalPaise: taxable + taxPaise };
};
