import { z } from "zod";
const str = z.string().trim().min(1).max(500),
  num = z.number().nonnegative().max(1e9),
  date = z.iso.date();
export const schemas = {
  product: {
    name: str,
    price: num.multipleOf(0.01),
    reorder: num.int().optional(),
    description: str.optional(),
    stock: num.int(),
    category: z.enum([
      "fert",
      "seed",
      "equipment",
      "partSale",
      "machine",
      "other",
    ]),
    image: z.number().int().min(0).max(47).optional(),
    pack: str.optional(),
    revision: num.int().optional(),
    reservable: z.literal("on").optional(),
  },
  brand: {
    name: str,
    phone: z.string().regex(/^\d{10}$/),
    address: str,
    hours: str,
    whatsapp: z.string().regex(/^\d{10}$/),
    logo: z.string().regex(/^\/[\w-]+\.png$/),
  },
  farm: {
    name: str,
    crop: str,
    area: num.positive(),
    budget: num.positive().optional(),
    date,
    location: str,
    variety: str.optional(),
    soilType: str.optional(),
    waterSource: str.optional(),
    target: date.optional(),
    notes: str.optional(),
  },
  expense: {
    fieldId: num.int().positive().optional(),
    name: str,
    amount: num,
    date,
    type: z.enum(["income", "cost"]),
  },
  activity: {
    crop: str.optional(),
    variety: str.optional(),
    growth: str.optional(),
    material: str.optional(),
    conditions: str.optional(),
    labour: num.optional(),
    fieldId: num.int().positive().optional(),
    quantity: num.optional(),
    measure: z.enum(["kg", "L", "mm", "bags", "hoursWorked"]).optional(),
    name: str,
    date,
    event: z.enum([
      "stage",
      "irrigation",
      "fert",
      "soil",
      "pests",
      "harvest",
      "sowing",
      "transplant",
      "weeding",
      "spray",
    ]),
    notes: str,
  },
  task: {
    fieldId: num.int().positive().optional(),
    name: str,
    date,
    status: z.enum(["planned", "done"]).default("planned"),
  },
  assessment: {
    age: num.optional(),
    part: str.optional(),
    color: str.optional(),
    last: str.optional(),
    symptoms: str.optional(),
    name: str,
    notes: str,
    date: date.optional(),
    fieldId: num.int().positive().optional(),
  },
  market: { name: str, price: num, date, source: str, location: str },
  weather: { name: str, date, source: str, location: str, rain: num.max(100) },
  booking: { product: num.int(), date, notes: str.optional() },
  reservation: {
    product: num.int().positive(),
    quantity: num.int().positive(),
    revision: num.int().positive(),
    notes: str.optional(),
  },
  enquiry: { product: num.int(), notes: str },
  help: { notes: str },
  ...Object.fromEntries(
    ["article", "scheme", "alert"].map((k) => [
      k,
      { name: str, notes: str, source: str, date },
    ]),
  ),
};
export const amount = z.number().int().positive().max(100_000_000_000);
export const id = z.number().int().positive();
const note = z.string().trim().max(180);
const entry = z.object({
  key: z.uuid(),
  date: z.iso.date(),
  note: note.default(""),
});
const movement = entry.extend({
  product: id,
  revision: id,
  quantity: id.max(1e9),
});
export const bookSchema = z.discriminatedUnion("type", [
  movement.extend({ type: z.literal("sale"), paid: z.boolean() }),
  movement.extend({ type: z.literal("purchase"), paise: amount }),
  movement.extend({ type: z.literal("damage"), note: note.min(1) }),
  entry.extend({
    type: z.literal("overhead"),
    note: note.min(1),
    paise: amount,
  }),
]);

export const envelope = z.object({
  deviceId: z.uuid(),
  rows: z
    .array(
      z.looseObject({
        kind: z.enum(["farm", "activity", "task", "expense", "assessment"]),
        id: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(500),
});
export const email = z.string().trim().toLowerCase().pipe(z.email().max(200));
import { accountId } from "./mobile.mjs";
export const identifier = z
  .string()
  .max(200)
  .transform(accountId)
  .pipe(z.union([email, z.string().regex(/^\+91[6-9]\d{9}$/)]));
export const password = z
  .string()
  .min(6)
  .max(128)
  .refine((v) => v.trim().length >= 6);
export const form = z.object({
  email: identifier,
  password: z.string().min(1).max(128),
  register: z.boolean(),
});
