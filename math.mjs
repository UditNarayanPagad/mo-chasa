export const formulas = [
  [
    "Acres → ha|ଏକର → ha|एकड़ → ha",
    "acre",
    "× 0.40468564224",
    (a) => a * 0.40468564224,
  ],
  ["Fertilizer|ସାର|खाद", "ha,kg/ha", "ha × kg/ha", (a, b) => a * b],
  ["Fertilizer cost|ସାର ଖର୍ଚ୍ଚ|खाद खर्च", "kg,₹/kg", "kg × ₹/kg", (a, b) => a * b],
  ["Seed|ବିହନ|बीज", "ha,kg/ha", "ha × kg/ha", (a, b) => a * b],
  ["Water (L)|ପାଣି|पानी", "m²,mm", "m² × mm", (a, b) => a * b],
  ["Pump|ପମ୍ପ|पंप", "kW,h,₹/kWh", "kW × h × ₹/kWh", (a, b, c) => a * b * c],
  ["Rental|ଭଡ଼ା|किराया", "h,₹/h", "h × ₹/h", (a, b) => a * b],
  ["Labour|ମଜୁରି|मजदूरी", "days,₹/day", "days × ₹/day", (a, b) => a * b],
  [
    "Cultivation|ଚାଷ ଖର୍ଚ୍ଚ|खेती खर्च",
    "inputs ₹,labour ₹,other ₹",
    "₹ + ₹ + ₹",
    (a, b, c) => a + b + c,
  ],
  ["Yield|ଅମଳ|उपज", "ha,kg/ha", "ha × kg/ha", (a, b) => a * b],
  ["Profit|ଲାଭ|लाभ", "income ₹,cost ₹", "income − cost", (a, b) => a - b],
  ["Break even|ସମ ଦର|सम मूल्य", "₹,kg", "₹ ÷ kg", (a, b) => a / b],
  ["Harvest income|ଅମଳ ଆୟ|फसल आय", "kg,₹/kg", "kg × ₹/kg", (a, b) => a * b],
  [
    "Bags|ବସ୍ତା|बोरी",
    "kg,kg/bag",
    "ceil(kg ÷ kg/bag)",
    (a, b) => Math.ceil(a / b),
  ],
  [
    "Plants|ଗଛ|पौधे",
    "m²,row cm,plant cm",
    "floor(m² × 10000 ÷ row ÷ plant)",
    (a, b, c) => Math.floor((a * 10000) / b / c),
  ],
  [
    "Crop age|ଫସଲ ବୟସ|फसल आयु",
    "date,today",
    "days",
    (a, b) => (b - a) / 86400000,
  ],
  [
    "Harvest date|ଅମଳ ତାରିଖ|कटाई तारीख",
    "date,days",
    "date + days",
    (a, b) => new Date(a + b * 86400000).toISOString().slice(0, 10),
  ],
];
export function calculate(i, values) {
  if (
    values.some((v) => !Number.isFinite(v) || v < 0) ||
    values.length !== formulas[i][1].split(",").length ||
    (i === 16 && values[1] > 36500)
  )
    return null;
  const result = formulas[i][3](...values);
  return typeof result === "string"
    ? result
    : Number.isFinite(result) && !(i === 15 && result < 0)
      ? Number(result.toFixed(6))
      : null;
}
