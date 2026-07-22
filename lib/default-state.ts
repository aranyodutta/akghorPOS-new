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
    product("vegetable-chop", "VC", "Vegetable Chop (2)", 800, "Savory", "purple", 10, { accent: "#7c3aed", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d07fa05f3c2e6fb4a6.png" }),
    product("mochar-chop", "MCH", "Mochar Chop (2)", 800, "Savory", "purple", 20, { accent: "#9333ea", imageUrl: "https://i.imgur.com/0ecrrKA.png" }),
    product("phuchka", "PK", "Phuchka (6)", 800, "Savory", "purple", 30, { trackInventory: false, accent: "#c026d3", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d0b27ab06b35ca1f6a.png" }),
    product("chandrapouli", "CP", "Chandrapouli (2)", 800, "Sweets", "purple", 40, { accent: "#9d174d", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d07fa05f61a06fb4a5.png" }),
    product("baked-sandesh", "BS", "Baked Sandesh (2)", 800, "Sweets", "purple", 50, { accent: "#b45309", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d07fa05f83316fb4a4.png" }),
    product("kacha-golla", "KG", "Kacha Golla", 800, "Sweets", "purple", 60, { accent: "#a16207", imageUrl: "https://i.imgur.com/8hgAghz.png" }),
    product("patisapta", "PS", "Patisapta (2)", 1000, "Sweets", "red", 70, { accent: "#dc2626", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d060741004166cbed6.png" }),
    product("jhal-muri", "JM", "Jhal Muri", 700, "Savory", "green", 80, { trackInventory: false, accent: "#15803d", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d05b2570a5a1cb27bb.png" }),
    product("misti-paan", "MP", "Misti Paan", 250, "Extras", "none", 90, { accent: "#047857", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d08c006b5d16abcfae.png" }),
    product("coffee", "MC", "Coffee", 500, "Drinks", "blue", 100, { trackInventory: false, accent: "#92400e", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d06074102d146cbed5.png" }),
    product("bengali-cha", "CHA", "Bengali Cha", 500, "Drinks", "blue", 110, { trackInventory: false, accent: "#c2410c", imageUrl: "https://i.imgur.com/6cCcBkW.png" }),
    product("water", "W", "Water", 100, "Drinks", "none", 120, { accent: "#0284c7", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d0ed66479dc3b42f76.png" }),
    product("coke", "C", "Coke", 200, "Drinks", "none", 130, { accent: "#dc2626", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d0a5ba95a7dbb6c7ba.png" }),
    product("pujor-mishti-box", "PMB", "Pujor Mishti Box", 1200, "Sweets", "none", 140, { accent: "#be123c", imageUrl: "https://storage.googleapis.com/msgsndr/slWdpqUTRhMfisMySSJ0/media/66fe07d0a5ba95c546b6c7b8.png" }),
    product("sindoor", "SND", "Sindoor", 200, "Extras", "none", 150, { dayIds: ["SAT", "SUN"], accent: "#e11d48", imageUrl: "https://i.imgur.com/MMLI93P.png" }),
    product("paan-leaves", "PL", "Paan Leaves (2)", 100, "Extras", "none", 160, { dayIds: ["SUN"], accent: "#16a34a", imageUrl: "https://i.imgur.com/qEXFQf5.png" }),
  ];

  const days = [
    { id: "FRI", label: "Friday", shortLabel: "Fri", active: true, sortOrder: 10 },
    { id: "SAT", label: "Saturday", shortLabel: "Sat", active: true, sortOrder: 20 },
    { id: "SUN", label: "Sunday", shortLabel: "Sun", active: true, sortOrder: 30 },
  ];

  const stations = [
    { id: "POS1", name: "Main Register", active: true, acceptsCash: true, acceptsZelle: true, displayEnabled: true, compactMode: false, registerScale: 100, displayScale: 100 },
    { id: "POS2", name: "Cash Register 2", active: true, acceptsCash: true, acceptsZelle: false, displayEnabled: true, compactMode: false, registerScale: 100, displayScale: 100 },
    { id: "POS3", name: "Cash Register 3", active: true, acceptsCash: true, acceptsZelle: false, displayEnabled: true, compactMode: false, registerScale: 100, displayScale: 100 },
  ];

  const displays = Object.fromEntries(stations.map((station) => [station.id, {
    stationId: station.id,
    dayId: "FRI",
    stage: "idle" as const,
    items: [],
    subtotalCents: 0,
    totalCents: 0,
    zelleFeeCents: 0,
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
      logoUrl: "https://assets.cdn.filesafe.space/slWdpqUTRhMfisMySSJ0/media/66f7050f5b684e16ab132d41.jpeg",
      sidebarLogoUrl: "/ak-ghor-white-logo.png",
      tagline: "Festival kitchen · Freshly served",
      primaryColor: "#8d1937",
      displayMediaUrl: "",
    },
    days,
    products,
    ticketTypes: [
      { id: "purple", name: "Purple", color: "#7137a8", sortOrder: 10 },
      { id: "red", name: "Red", color: "#c73c47", sortOrder: 20 },
      { id: "green", name: "Green", color: "#237c50", sortOrder: 30 },
      { id: "blue", name: "Blue", color: "#2d67aa", sortOrder: 40 },
    ],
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
    zelleSettings: {
      currentAccountId: "zelle-ad",
      processingFeeEnabled: false,
      processingFeeCents: 0,
      switchLog: [],
    },
    adjustments: [],
    counters: { global: 0, byStation: Object.fromEntries(stations.map((station) => [station.id, 0])) },
    updatedAt: now,
  };
}
