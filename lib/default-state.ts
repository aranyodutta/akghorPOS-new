import type { AppState, Product } from "./types";

const product = (
  id: string,
  code: string,
  name: string,
  priceCents: number,
  category: string,
  ticketColor: Product["ticketColor"],
  sortOrder: number,
  options: Partial<Product> = {},
): Product => ({
  id,
  code,
  name,
  category,
  priceCents,
  ticketColor,
  active: true,
  trackInventory: true,
  dayIds: ["FRI", "SAT", "SUN"],
  sortOrder,
  imageUrl: "",
  accent: "#8d1937",
  ...options,
});

export function createDefaultState(now = Date.now()): AppState {
  const products: Product[] = [
    product("vegetable-chop", "VC", "Vegetable Chop (2)", 800, "Savory", "purple", 10, { accent: "#7c3aed" }),
    product("mochar-chop", "MCH", "Mochar Chop (2)", 800, "Savory", "purple", 20, { accent: "#9333ea" }),
    product("phuchka", "PK", "Phuchka (6)", 800, "Savory", "purple", 30, { trackInventory: false, accent: "#c026d3" }),
    product("chandrapouli", "CP", "Chandrapouli (2)", 800, "Sweets", "purple", 40, { accent: "#9d174d" }),
    product("baked-sandesh", "BS", "Baked Sandesh (2)", 800, "Sweets", "purple", 50, { accent: "#b45309" }),
    product("kacha-golla", "KG", "Kacha Golla", 800, "Sweets", "purple", 60, { accent: "#a16207" }),
    product("patisapta", "PS", "Patisapta (2)", 1000, "Sweets", "red", 70, { accent: "#dc2626" }),
    product("jhal-muri", "JM", "Jhal Muri", 700, "Savory", "green", 80, { trackInventory: false, accent: "#15803d" }),
    product("misti-paan", "MP", "Misti Paan", 250, "Extras", "none", 90, { accent: "#047857" }),
    product("coffee", "MC", "Coffee", 500, "Drinks", "blue", 100, { trackInventory: false, accent: "#92400e" }),
    product("bengali-cha", "CHA", "Bengali Cha", 500, "Drinks", "blue", 110, { trackInventory: false, accent: "#c2410c" }),
    product("water", "W", "Water", 100, "Drinks", "none", 120, { accent: "#0284c7" }),
    product("coke", "C", "Coke", 200, "Drinks", "none", 130, { accent: "#dc2626" }),
    product("pujor-mishti-box", "PMB", "Pujor Mishti Box", 1200, "Sweets", "none", 140, { accent: "#be123c" }),
    product("sindoor", "SND", "Sindoor", 200, "Extras", "none", 150, { dayIds: ["SAT", "SUN"], accent: "#e11d48" }),
    product("paan-leaves", "PL", "Paan Leaves (2)", 100, "Extras", "none", 160, { dayIds: ["SUN"], accent: "#16a34a" }),
  ];

  const days = [
    { id: "FRI", label: "Friday", shortLabel: "Fri", active: true, sortOrder: 10 },
    { id: "SAT", label: "Saturday", shortLabel: "Sat", active: true, sortOrder: 20 },
    { id: "SUN", label: "Sunday", shortLabel: "Sun", active: true, sortOrder: 30 },
  ];

  const stations = [
    { id: "POS1", name: "Main Register", active: true, acceptsCash: true, acceptsZelle: true, displayEnabled: true, compactMode: false },
    { id: "POS2", name: "Cash Register 2", active: true, acceptsCash: true, acceptsZelle: false, displayEnabled: true, compactMode: false },
    { id: "POS3", name: "Cash Register 3", active: true, acceptsCash: true, acceptsZelle: false, displayEnabled: true, compactMode: false },
  ];

  const displays = Object.fromEntries(stations.map((station) => [station.id, {
    stationId: station.id,
    dayId: "FRI",
    stage: "idle" as const,
    items: [],
    subtotalCents: 0,
    totalCents: 0,
    orderId: null,
    orderNumber: null,
    paymentMethod: null,
    paymentStatus: null,
    updatedAt: now,
  }]));

  return {
    event: {
      id: "ak-ghor-2026",
      name: "AK Ghor Festival Stall",
      year: 2026,
      currency: "USD",
      activeDayId: "FRI",
      brandName: "AK GHOR",
      tagline: "Festival kitchen · Freshly served",
      primaryColor: "#8d1937",
      displayMediaUrl: "",
    },
    days,
    products,
    stations,
    inventory: days.flatMap((day) => products.map((item) => ({
      dayId: day.id,
      productId: item.id,
      initial: item.trackInventory ? 80 : 0,
      current: item.trackInventory ? 80 : 0,
      track: item.trackInventory,
      updatedAt: now,
    }))),
    orders: [],
    displays,
    zelleAccounts: [
      { id: "zelle-ad", code: "AD", label: "AD", bank: "Chase", qrUrl: "", active: true, sortOrder: 10 },
      { id: "zelle-ar", code: "AR", label: "AR", bank: "TD Bank", qrUrl: "", active: true, sortOrder: 20 },
      { id: "zelle-skd", code: "SKD", label: "SKD", bank: "Wells Fargo", qrUrl: "", active: true, sortOrder: 30 },
      { id: "zelle-sc", code: "SC", label: "SC", bank: "", qrUrl: "", active: false, sortOrder: 40 },
      { id: "zelle-pd", code: "PD", label: "PD", bank: "", qrUrl: "", active: false, sortOrder: 50 },
    ],
    adjustments: [],
    counters: { global: 0, byStation: Object.fromEntries(stations.map((station) => [station.id, 0])) },
    updatedAt: now,
  };
}
