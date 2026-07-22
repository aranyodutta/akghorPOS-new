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
    case "UPSERT_STATION": {
      const index = state.stations.findIndex((station) => station.id === action.payload.id);
      if (index >= 0) state.stations[index] = action.payload;
      else state.stations.push(action.payload);
      state.counters.byStation[action.payload.id] ??= 0;
      state.displays[action.payload.id] ??= emptyDisplay(action.payload.id, state.event.activeDayId, now);
      break;
    }
    case "UPSERT_ZELLE_ACCOUNT": {
      const index = state.zelleAccounts.findIndex((account) => account.id === action.payload.id);
      if (index >= 0) state.zelleAccounts[index] = action.payload;
      else state.zelleAccounts.push(action.payload);
      state.zelleAccounts.sort((a, b) => a.sortOrder - b.sortOrder);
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
        totalCents: subtotalCents,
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
        totalCents: subtotalCents,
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
