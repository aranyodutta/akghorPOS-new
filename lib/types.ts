export type DayId = string;
export type StationId = string;
export type ProductId = string;

export type TicketColor = string;
export type PaymentMethod = "Cash" | "Zelle";
export type PaymentStatus = "received" | "waiting" | "review" | "overdue" | "missing";

export interface DayConfig {
  id: DayId;
  label: string;
  shortLabel: string;
  active: boolean;
  sortOrder: number;
}

export interface EventConfig {
  id: string;
  name: string;
  year: number;
  currency: string;
  activeDayId: DayId;
  brandName: string;
  logoUrl: string;
  sidebarLogoUrl: string;
  tagline: string;
  primaryColor: string;
  displayMediaUrl: string;
}

export interface Product {
  id: ProductId;
  code: string;
  name: string;
  category: string;
  priceCents: number;
  ticketColor: TicketColor;
  active: boolean;
  trackInventory: boolean;
  dayIds: DayId[];
  sortOrder: number;
  imageUrl: string;
  accent: string;
}

export interface TicketType {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

export interface Station {
  id: StationId;
  name: string;
  active: boolean;
  acceptsCash: boolean;
  acceptsZelle: boolean;
  displayEnabled: boolean;
  compactMode: boolean;
  registerScale: number;
  displayScale: number;
}

export interface InventoryRecord {
  dayId: DayId;
  productId: ProductId;
  initial: number;
  current: number;
  track: boolean;
  updatedAt: number;
}

export interface OrderItem {
  productId: ProductId;
  code: string;
  name: string;
  priceCents: number;
  quantity: number;
  ticketColor: TicketColor;
}

export interface Order {
  id: string;
  clientRequestId: string;
  eventId: string;
  dayId: DayId;
  stationId: StationId;
  orderNumber: number;
  stationOrderNumber: number;
  items: OrderItem[];
  subtotalCents: number;
  totalCents: number;
  zelleFeeCents?: number;
  zelleAccountId?: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: "open" | "void";
  createdAt: number;
  updatedAt: number;
  voidReason?: string;
}

export interface DisplayState {
  stationId: StationId;
  dayId: DayId;
  stage: "idle" | "cart" | "payment";
  items: OrderItem[];
  subtotalCents: number;
  totalCents: number;
  zelleFeeCents?: number;
  orderId: string | null;
  orderNumber: number | null;
  paymentMethod: PaymentMethod | null;
  paymentStatus: PaymentStatus | null;
  updatedAt: number;
}

export interface ZelleAccount {
  id: string;
  code: string;
  label: string;
  bank: string;
  qrUrl: string;
  active: boolean;
  sortOrder: number;
}

export interface ZelleSwitchLogEntry {
  id: string;
  fromAccountId: string | null;
  toAccountId: string;
  createdAt: number;
}

export interface ZelleSettings {
  currentAccountId: string;
  processingFeeEnabled: boolean;
  processingFeeCents: number;
  switchLog: ZelleSwitchLogEntry[];
}

export interface InventoryAdjustment {
  id: string;
  dayId: DayId;
  productId: ProductId;
  delta: number;
  reason: "restock" | "damaged" | "complimentary" | "missing" | "correction" | "sale" | "void";
  stationId?: StationId;
  orderId?: string;
  createdAt: number;
}

export interface AppState {
  event: EventConfig;
  days: DayConfig[];
  products: Product[];
  ticketTypes: TicketType[];
  stations: Station[];
  inventory: InventoryRecord[];
  orders: Order[];
  displays: Record<StationId, DisplayState>;
  zelleAccounts: ZelleAccount[];
  zelleSettings: ZelleSettings;
  adjustments: InventoryAdjustment[];
  counters: {
    global: number;
    byStation: Record<StationId, number>;
  };
  updatedAt: number;
}

export type StateAction =
  | { type: "SAVE_EVENT"; payload: Partial<EventConfig> }
  | { type: "UPSERT_DAY"; payload: DayConfig }
  | { type: "UPSERT_PRODUCT"; payload: Product }
  | { type: "ARCHIVE_PRODUCT"; payload: { productId: ProductId } }
  | { type: "DELETE_PRODUCT"; payload: { productId: ProductId } }
  | { type: "UPSERT_TICKET_TYPE"; payload: TicketType }
  | { type: "DELETE_TICKET_TYPE"; payload: { ticketTypeId: string } }
  | { type: "UPSERT_STATION"; payload: Station }
  | { type: "UPSERT_ZELLE_ACCOUNT"; payload: ZelleAccount }
  | { type: "SWITCH_ZELLE_ACCOUNT"; payload: { accountId: string } }
  | { type: "SAVE_ZELLE_FEE"; payload: { enabled: boolean; amountCents: number } }
  | { type: "CLEAR_ZELLE_SWITCH_LOG"; payload?: Record<string, never> }
  | { type: "SET_INVENTORY"; payload: { dayId: DayId; productId: ProductId; initial: number; current: number; track: boolean } }
  | { type: "ADJUST_INVENTORY"; payload: { dayId: DayId; productId: ProductId; delta: number; reason: InventoryAdjustment["reason"] } }
  | { type: "SYNC_DISPLAY_CART"; payload: { stationId: StationId; dayId: DayId; items: Array<{ productId: ProductId; quantity: number }> } }
  | { type: "CLEAR_DISPLAY"; payload: { stationId: StationId } }
  | { type: "CREATE_ORDER"; payload: { clientRequestId: string; stationId: StationId; dayId: DayId; paymentMethod: PaymentMethod; items: Array<{ productId: ProductId; quantity: number }> } }
  | { type: "UPDATE_PAYMENT_STATUS"; payload: { orderId: string; paymentStatus: PaymentStatus } }
  | { type: "VOID_ORDER"; payload: { orderId: string; reason: string } }
  | { type: "RESET_DEMO"; payload?: Record<string, never> };

export interface MutationResult {
  orderId?: string;
  orderNumber?: number;
  duplicate?: boolean;
}
