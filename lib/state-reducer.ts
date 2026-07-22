import { createDefaultState } from "./default-state";
import type { AppState, DisplayState, MutationResult, Order, OrderItem, PaymentStatus, StateAction } from "./types";

export class StateActionError extends Error {
  constructor(message: string, public code = "INVALID_ACTION", public status = 400) {
    super(message);
  }
}

function cloneState(state: AppState): AppState {
  return JSON.parse(JSON.stringify(state)) as AppState;
}

function requireProduct(state: AppState, productId: string) {
  const item = state.products.find((candidate) => candidate.id === productId);
  if (!item) throw new StateActionError("That item no longer exists.", "PRODUCT_NOT_FOUND", 404);
  return item;
}

function emptyDisplay(stationId: string, dayId: string, now: number): DisplayState {
  return {
    stationId,
    dayId,
    stage: "idle",
    items: [],
    subtotalCents: 0,
    totalCents: 0,
    zelleFeeCents: 0,
    orderId: null,
    orderNumber: null,
    paymentMethod: null,
    paymentStatus: null,
    updatedAt: now,
  };
}

function buildItems(state: AppState, items: Array<{ productId: string; quantity: number }>, dayId: string): OrderItem[] {
  if (!items.length) throw new StateActionError("Add at least one item before checking out.", "EMPTY_CART");
  return items.map(({ productId, quantity }) => {
    const product = requireProduct(state, productId);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
      throw new StateActionError(`Invalid quantity for ${product.name}.`, "INVALID_QUANTITY");
    }
    if (!product.active || !product.dayIds.includes(dayId)) {
      throw new StateActionError(`${product.name} is not available for this day.`, "PRODUCT_UNAVAILABLE", 409);
    }
    return {
      productId,
      code: product.code,
      name: product.name,
      priceCents: product.priceCents,
      quantity,
      ticketColor: product.ticketColor,
    };
  });
}

export function reduceState(source: AppState, action: StateAction, now = Date.now()): { state: AppState; result: MutationResult } {
  if (action.type === "RESET_DEMO") return { state: createDefaultState(now), result: {} };
  const state = cloneState(source);
  let result: MutationResult = {};

  switch (action.type) {
    case "SAVE_EVENT": {
      state.event = { ...state.event, ...action.payload };
      break;
    }
    case "UPSERT_DAY": {
      const index = state.days.findIndex((day) => day.id === action.payload.id);
      if (index >= 0) state.days[index] = action.payload;
      else state.days.push(action.payload);
      state.days.sort((a, b) => a.sortOrder - b.sortOrder);
      for (const product of state.products) {
        if (!state.inventory.some((row) => row.dayId === action.payload.id && row.productId === product.id)) {
          state.inventory.push({ dayId: action.payload.id, productId: product.id, initial: 0, current: 0, track: product.trackInventory, updatedAt: now });
        }
      }
      break;
    }
    case "UPSERT_PRODUCT": {
      const next = { ...action.payload, priceCents: Math.max(0, Math.round(action.payload.priceCents)) };
      if (next.ticketColor !== "none" && !state.ticketTypes.some((ticket) => ticket.id === next.ticketColor)) {
        throw new StateActionError("Choose an available ticket type.", "TICKET_TYPE_NOT_FOUND", 404);
      }
      const index = state.products.findIndex((item) => item.id === next.id);
      if (index >= 0) state.products[index] = next;
      else state.products.push(next);
      state.products.sort((a, b) => a.sortOrder - b.sortOrder);
      for (const day of state.days) {
        const row = state.inventory.find((candidate) => candidate.dayId === day.id && candidate.productId === next.id);
        if (row) {
          row.track = next.trackInventory;
          row.updatedAt = now;
        } else {
          state.inventory.push({ dayId: day.id, productId: next.id, initial: 0, current: 0, track: next.trackInventory, updatedAt: now });
        }
      }
      break;
    }
    case "ARCHIVE_PRODUCT": {
      const product = requireProduct(state, action.payload.productId);
      product.active = false;
      break;
    }
    case "DELETE_PRODUCT": {
      const product = requireProduct(state, action.payload.productId);
      state.products = state.products.filter((item) => item.id !== product.id);
      state.inventory = state.inventory.filter((row) => row.productId !== product.id);
      for (const display of Object.values(state.displays)) {
        if (display.stage !== "cart") continue;
        display.items = display.items.filter((item) => item.productId !== product.id);
        display.subtotalCents = display.items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
        display.totalCents = display.subtotalCents;
        display.updatedAt = now;
        if (!display.items.length) Object.assign(display, emptyDisplay(display.stationId, display.dayId, now));
      }
      break;
    }
    case "UPSERT_TICKET_TYPE": {
      const ticket = {
        ...action.payload,
        id: action.payload.id.trim().toLowerCase(),
        name: action.payload.name.trim(),
        color: /^#[0-9a-f]{6}$/i.test(action.payload.color) ? action.payload.color : "#6b7280",
      };
      if (!ticket.id || ticket.id === "none" || !ticket.name) throw new StateActionError("Ticket name is required.", "INVALID_TICKET_TYPE");
      const index = state.ticketTypes.findIndex((item) => item.id === ticket.id);
      if (index >= 0) state.ticketTypes[index] = ticket;
      else state.ticketTypes.push(ticket);
      state.ticketTypes.sort((a, b) => a.sortOrder - b.sortOrder);
      break;
    }
    case "DELETE_TICKET_TYPE": {
      if (action.payload.ticketTypeId === "none") throw new StateActionError("No ticket cannot be deleted.", "INVALID_TICKET_TYPE");
      if (!state.ticketTypes.some((item) => item.id === action.payload.ticketTypeId)) throw new StateActionError("Ticket type not found.", "TICKET_TYPE_NOT_FOUND", 404);
      state.ticketTypes = state.ticketTypes.filter((item) => item.id !== action.payload.ticketTypeId);
      for (const product of state.products) if (product.ticketColor === action.payload.ticketTypeId) product.ticketColor = "none";
      break;
    }
    case "UPSERT_STATION": {
      const station = {
        ...action.payload,
        registerScale: Math.max(80, Math.min(125, Math.round(action.payload.registerScale || 100))),
        displayScale: Math.max(80, Math.min(125, Math.round(action.payload.displayScale || 100))),
      };
      const index = state.stations.findIndex((candidate) => candidate.id === station.id);
      if (index >= 0) state.stations[index] = station;
      else state.stations.push(station);
      state.counters.byStation[station.id] ??= 0;
      state.displays[station.id] ??= emptyDisplay(station.id, state.event.activeDayId, now);
      break;
    }
    case "UPSERT_ZELLE_ACCOUNT": {
      const index = state.zelleAccounts.findIndex((account) => account.id === action.payload.id);
      if (index >= 0) state.zelleAccounts[index] = action.payload;
      else state.zelleAccounts.push(action.payload);
      state.zelleAccounts.sort((a, b) => a.sortOrder - b.sortOrder);
      if (!state.zelleAccounts.some((account) => account.id === state.zelleSettings.currentAccountId && account.active)) {
        state.zelleSettings.currentAccountId = state.zelleAccounts.find((account) => account.active)?.id || "";
      }
      break;
    }
    case "SWITCH_ZELLE_ACCOUNT": {
      const account = state.zelleAccounts.find((candidate) => candidate.id === action.payload.accountId && candidate.active);
      if (!account) throw new StateActionError("That Zelle account is unavailable.", "ZELLE_ACCOUNT_NOT_FOUND", 404);
      if (account.id === state.zelleSettings.currentAccountId) return { state: source, result: {} };
      state.zelleSettings.switchLog.unshift({
        id: `zelle-switch-${crypto.randomUUID()}`,
        fromAccountId: state.zelleSettings.currentAccountId || null,
        toAccountId: account.id,
        createdAt: now,
      });
      state.zelleSettings.switchLog = state.zelleSettings.switchLog.slice(0, 250);
      state.zelleSettings.currentAccountId = account.id;
      break;
    }
    case "SAVE_ZELLE_FEE": {
      state.zelleSettings.processingFeeEnabled = Boolean(action.payload.enabled);
      state.zelleSettings.processingFeeCents = Math.max(0, Math.min(2000, Math.round(action.payload.amountCents)));
      break;
    }
    case "CLEAR_ZELLE_SWITCH_LOG": {
      state.zelleSettings.switchLog = [];
      break;
    }
    case "SET_INVENTORY": {
      const { dayId, productId, initial, current, track } = action.payload;
      requireProduct(state, productId);
      const row = state.inventory.find((candidate) => candidate.dayId === dayId && candidate.productId === productId);
      const clean = { initial: Math.max(0, Math.round(initial)), current: Math.max(0, Math.round(current)) };
      if (row) Object.assign(row, clean, { track, updatedAt: now });
      else state.inventory.push({ dayId, productId, ...clean, track, updatedAt: now });
      break;
    }
    case "ADJUST_INVENTORY": {
      const { dayId, productId, delta, reason } = action.payload;
      requireProduct(state, productId);
      const row = state.inventory.find((candidate) => candidate.dayId === dayId && candidate.productId === productId);
      if (!row) throw new StateActionError("Inventory has not been set up for this item.", "INVENTORY_NOT_FOUND", 404);
      const next = row.current + Math.round(delta);
      if (next < 0) throw new StateActionError("This adjustment would make stock negative.", "INSUFFICIENT_STOCK", 409);
      row.current = next;
      row.updatedAt = now;
      state.adjustments.unshift({ id: `adj-${crypto.randomUUID()}`, dayId, productId, delta: Math.round(delta), reason, createdAt: now });
      break;
    }
    case "SYNC_DISPLAY_CART": {
      const station = state.stations.find((candidate) => candidate.id === action.payload.stationId && candidate.active);
      if (!station) throw new StateActionError("Register is unavailable.", "STATION_NOT_FOUND", 404);
      const items = buildItems(state, action.payload.items, action.payload.dayId);
      const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
      state.displays[station.id] = {
        stationId: station.id,
        dayId: action.payload.dayId,
        stage: "cart",
        items,
        subtotalCents,
        totalCents: subtotalCents,
        zelleFeeCents: 0,
        orderId: null,
        orderNumber: null,
        paymentMethod: null,
        paymentStatus: null,
        updatedAt: now,
      };
      break;
    }
    case "CLEAR_DISPLAY": {
      const station = state.stations.find((candidate) => candidate.id === action.payload.stationId);
      if (!station) throw new StateActionError("Register is unavailable.", "STATION_NOT_FOUND", 404);
      state.displays[station.id] = emptyDisplay(station.id, state.displays[station.id]?.dayId || state.event.activeDayId, now);
      break;
    }
    case "CREATE_ORDER": {
      const existing = state.orders.find((order) => order.clientRequestId === action.payload.clientRequestId);
      if (existing) {
        return { state: source, result: { orderId: existing.id, orderNumber: existing.orderNumber, duplicate: true } };
      }
      const station = state.stations.find((candidate) => candidate.id === action.payload.stationId && candidate.active);
      if (!station) throw new StateActionError("Register is unavailable.", "STATION_NOT_FOUND", 404);
      if ((action.payload.paymentMethod === "Cash" && !station.acceptsCash) || (action.payload.paymentMethod === "Zelle" && !station.acceptsZelle)) {
        throw new StateActionError(`${action.payload.paymentMethod} is not enabled on this register.`, "PAYMENT_NOT_ALLOWED", 409);
      }
      const day = state.days.find((candidate) => candidate.id === action.payload.dayId && candidate.active);
      if (!day) throw new StateActionError("This event day is unavailable.", "DAY_NOT_FOUND", 404);
      const items = buildItems(state, action.payload.items, day.id);

      for (const item of items) {
        const row = state.inventory.find((candidate) => candidate.dayId === day.id && candidate.productId === item.productId);
        if (row?.track && row.current < item.quantity) {
          throw new StateActionError(`Only ${row.current} ${item.name} left. Refresh the cart and try again.`, "INSUFFICIENT_STOCK", 409);
        }
      }

      const orderId = `order-${crypto.randomUUID()}`;
      for (const item of items) {
        const row = state.inventory.find((candidate) => candidate.dayId === day.id && candidate.productId === item.productId);
        if (!row?.track) continue;
        row.current -= item.quantity;
        row.updatedAt = now;
        state.adjustments.unshift({ id: `adj-${crypto.randomUUID()}`, dayId: day.id, productId: item.productId, delta: -item.quantity, reason: "sale", stationId: station.id, orderId, createdAt: now });
      }

      state.counters.global += 1;
      state.counters.byStation[station.id] = (state.counters.byStation[station.id] ?? 0) + 1;
      const subtotalCents = items.reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
      const paymentStatus: PaymentStatus = action.payload.paymentMethod === "Cash" ? "received" : "waiting";
      const zelleAccount = action.payload.paymentMethod === "Zelle"
        ? state.zelleAccounts.find((account) => account.id === state.zelleSettings.currentAccountId && account.active)
        : undefined;
      if (action.payload.paymentMethod === "Zelle" && !zelleAccount) {
        throw new StateActionError("Select an active Zelle account before accepting Zelle.", "ZELLE_ACCOUNT_NOT_FOUND", 409);
      }
      const zelleFeeCents = action.payload.paymentMethod === "Zelle" && state.zelleSettings.processingFeeEnabled
        ? state.zelleSettings.processingFeeCents
        : 0;
      const totalCents = subtotalCents + zelleFeeCents;
      const order: Order = {
        id: orderId,
        clientRequestId: action.payload.clientRequestId,
        eventId: state.event.id,
        dayId: day.id,
        stationId: station.id,
        orderNumber: state.counters.global,
        stationOrderNumber: state.counters.byStation[station.id],
        items,
        subtotalCents,
        totalCents,
        zelleFeeCents,
        zelleAccountId: zelleAccount?.id || null,
        paymentMethod: action.payload.paymentMethod,
        paymentStatus,
        status: "open" as const,
        createdAt: now,
        updatedAt: now,
      };
      state.orders.unshift(order);
      state.displays[station.id] = {
        stationId: station.id,
        dayId: day.id,
        stage: "payment",
        items,
        subtotalCents,
        totalCents,
        zelleFeeCents,
        orderId,
        orderNumber: order.orderNumber,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        updatedAt: now,
      };
      result = { orderId, orderNumber: order.orderNumber };
      break;
    }
    case "UPDATE_PAYMENT_STATUS": {
      const order = state.orders.find((candidate) => candidate.id === action.payload.orderId);
      if (!order) throw new StateActionError("Order not found.", "ORDER_NOT_FOUND", 404);
      if (order.status === "void") throw new StateActionError("A voided order cannot be updated.", "ORDER_VOID", 409);
      order.paymentStatus = action.payload.paymentStatus;
      order.updatedAt = now;
      const display = state.displays[order.stationId];
      if (display?.orderId === order.id) {
        display.paymentStatus = action.payload.paymentStatus;
        display.updatedAt = now;
      }
      break;
    }
    case "VOID_ORDER": {
      const order = state.orders.find((candidate) => candidate.id === action.payload.orderId);
      if (!order) throw new StateActionError("Order not found.", "ORDER_NOT_FOUND", 404);
      if (order.status === "void") return { state: source, result: {} };
      order.status = "void";
      order.voidReason = action.payload.reason.trim() || "Voided by operator";
      order.updatedAt = now;
      for (const item of order.items) {
        const row = state.inventory.find((candidate) => candidate.dayId === order.dayId && candidate.productId === item.productId);
        if (!row?.track) continue;
        row.current += item.quantity;
        row.updatedAt = now;
        state.adjustments.unshift({ id: `adj-${crypto.randomUUID()}`, dayId: order.dayId, productId: item.productId, delta: item.quantity, reason: "void", stationId: order.stationId, orderId: order.id, createdAt: now });
      }
      if (state.displays[order.stationId]?.orderId === order.id) state.displays[order.stationId] = emptyDisplay(order.stationId, order.dayId, now);
      break;
    }
  }

  state.updatedAt = now;
  return { state, result };
}
