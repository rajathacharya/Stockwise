function date(d = 0) {
  let t = new Date();
  t.setDate(t.getDate() - d);
  return [t.getFullYear(), t.getMonth() + 1, t.getDate()]
    .map((x) => String(x).padStart(2, "0"))
    .join("-");
}
export function sample() {
  let sales = [],
    products = [
      "Mobile charger",
      "Earphones",
      "Power bank",
      "USB-C cable",
      "Wireless mouse",
      "Bluetooth speaker",
      "Phone stand",
      "HDMI cable",
      "Laptop sleeve",
      "Car adapter",
      "Screen protector",
      "Mini tripod",
    ].map((name, id) => {
      let stock = [10, 25, 30, 7, 42, 24, 0, 53, 33, 29, 81, 14][id],
        price = [499, 699, 1599, 299, 899, 1999, 349, 449, 799, 499, 149, 599][
          id
        ],
        cost = id === 9 ? 530 : Math.round(price * 0.64);
      for (let m = 0; m < 13; m++) {
        let q = Math.round(
          [65, 40, 12, 54, 21, 16, 25, 18, 10, 8, 47, 0][id] *
            (m === 0
              ? 1
              : m === 1
                ? 0.82
                : m === 4
                  ? 1.5
                  : 0.82 + 0.3 * Math.sin(m + id)),
        );
        for (let j = 0; j < q; j++)
          sales.push({
            id,
            date: date(m * 30 + ((j * 17 + id * 7 + Math.floor(j / 4)) % 30)),
            qty: 1,
            price,
            cost,
          });
      }
      return {
        id,
        name,
        stock,
        price,
        cost,
        min: id === 1 ? 25 : 12,
        code: "8901000" + String(id).padStart(5, "0"),
        created: date(390),
        quotes: [
          ["TechSource", cost],
          ["Metro Digital", Math.round(cost * (id % 2 ? 0.92 : 1.06))],
        ],
      };
    });
  return { products, sales };
}
