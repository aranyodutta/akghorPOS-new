import assert from "node:assert/strict";
import test from "node:test";
import { createDefaultState } from "../lib/default-state";
import { reduceState, StateActionError } from "../lib/state-reducer";

const sale = (clientRequestId: string, stationId = "POS1", paymentMethod: "Cash" | "Zelle" = "Cash") => ({
  type: "CREATE_ORDER" as const,
  payload: {
    clientRequestId,
    stationId,
    dayId: "FRI",
    paymentMethod,
    items: [{ productId: "vegetable-chop", quantity: 1 }],
  },
});

test("checkout updates the order, inventory, counters, and paired display together", () => {
  const source = createDefaultState(1000);
  const result = reduceState(source, sale("cash-one"), 2000);
  assert.equal(result.state.orders.length, 1);
  assert.equal(result.state.orders[0].orderNumber, 1);
  assert.equal(result.state.orders[0].paymentStatus, "received");
  assert.equal(result.state.counters.global, 1);
  assert.equal(result.state.inventory.find((row) => row.dayId === "FRI" && row.productId === "vegetable-chop")?.current, 79);
  assert.equal(result.state.displays.POS1.orderNumber, 1);
  assert.equal(result.state.displays.POS2.stage, "idle");
  assert.equal(result.state.orders[0].items[0].ticketColor, "purple");
});

test("replaying an offline request is idempotent", () => {
  const first = reduceState(createDefaultState(), sale("same-request"));
  const replay = reduceState(first.state, sale("same-request"));
  assert.equal(replay.result.duplicate, true);
  assert.equal(replay.state.orders.length, 1);
  assert.equal(replay.state.inventory.find((row) => row.dayId === "FRI" && row.productId === "vegetable-chop")?.current, 79);
});

test("the final item cannot be sold twice", () => {
  const source = createDefaultState();
  const prepared = reduceState(source, {
    type: "SET_INVENTORY",
    payload: { dayId: "FRI", productId: "vegetable-chop", initial: 1, current: 1, track: true },
  }).state;
  const first = reduceState(prepared, sale("last-one")).state;
  assert.throws(() => reduceState(first, sale("too-late")), (error) => error instanceof StateActionError && error.code === "INSUFFICIENT_STOCK");
});

test("register payment rules are enforced on the server", () => {
  assert.throws(() => reduceState(createDefaultState(), sale("bad-zelle", "POS2", "Zelle")), (error) => error instanceof StateActionError && error.code === "PAYMENT_NOT_ALLOWED");
});

test("voiding restores tracked stock once and preserves the audit record", () => {
  const first = reduceState(createDefaultState(), sale("void-me"));
  const orderId = first.state.orders[0].id;
  const voided = reduceState(first.state, { type: "VOID_ORDER", payload: { orderId, reason: "Test" } });
  const repeated = reduceState(voided.state, { type: "VOID_ORDER", payload: { orderId, reason: "Again" } });
  assert.equal(repeated.state.orders[0].status, "void");
  assert.equal(repeated.state.inventory.find((row) => row.dayId === "FRI" && row.productId === "vegetable-chop")?.current, 80);
  assert.equal(repeated.state.adjustments.filter((item) => item.reason === "void").length, 1);
});

test("late Zelle confirmation does not interrupt the next customer", () => {
  const first = reduceState(createDefaultState(), sale("zelle-one", "POS1", "Zelle"));
  const orderId = first.state.orders[0].id;
  assert.equal(first.state.displays.POS1.paymentStatus, "waiting");
  const cleared = reduceState(first.state, { type: "CLEAR_DISPLAY", payload: { stationId: "POS1" } });
  const received = reduceState(cleared.state, { type: "UPDATE_PAYMENT_STATUS", payload: { orderId, paymentStatus: "received" } });
  assert.equal(received.state.orders[0].paymentStatus, "received");
  assert.equal(received.state.displays.POS1.stage, "idle");
});

test("switching the active Zelle account creates a timestamped audit entry", () => {
  const switched = reduceState(createDefaultState(), { type: "SWITCH_ZELLE_ACCOUNT", payload: { accountId: "zelle-ar" } }, 5000);
  assert.equal(switched.state.zelleSettings.currentAccountId, "zelle-ar");
  assert.equal(switched.state.zelleSettings.switchLog.length, 1);
  assert.equal(switched.state.zelleSettings.switchLog[0].fromAccountId, "zelle-ad");
  assert.equal(switched.state.zelleSettings.switchLog[0].toAccountId, "zelle-ar");
  assert.equal(switched.state.zelleSettings.switchLog[0].createdAt, 5000);
});

test("the configured processing fee applies only to Zelle orders", () => {
  const configured = reduceState(createDefaultState(), { type: "SAVE_ZELLE_FEE", payload: { enabled: true, amountCents: 125 } }).state;
  const zelle = reduceState(configured, sale("fee-zelle", "POS1", "Zelle")).state;
  assert.equal(zelle.orders[0].subtotalCents, 800);
  assert.equal(zelle.orders[0].zelleFeeCents, 125);
  assert.equal(zelle.orders[0].totalCents, 925);
  assert.equal(zelle.orders[0].zelleAccountId, "zelle-ad");
  assert.equal(zelle.displays.POS1.totalCents, 925);
  assert.equal(zelle.displays.POS1.zelleFeeCents, 125);

  const cash = reduceState(configured, sale("fee-cash", "POS1", "Cash")).state;
  assert.equal(cash.orders[0].zelleFeeCents, 0);
  assert.equal(cash.orders[0].totalCents, 800);
});

test("ticket types can be added, recolored, and deleted without changing order history", () => {
  const added = reduceState(createDefaultState(), { type: "UPSERT_TICKET_TYPE", payload: { id: "orange", name: "Orange", color: "#f97316", sortOrder: 50 } }).state;
  assert.equal(added.ticketTypes.find((ticket) => ticket.id === "orange")?.color, "#f97316");
  const assigned = reduceState(added, { type: "UPSERT_PRODUCT", payload: { ...added.products[0], ticketColor: "orange" } }).state;
  const ordered = reduceState(assigned, sale("orange-order")).state;
  assert.equal(ordered.orders[0].items[0].ticketColor, "orange");
  const deleted = reduceState(ordered, { type: "DELETE_TICKET_TYPE", payload: { ticketTypeId: "orange" } }).state;
  assert.equal(deleted.ticketTypes.some((ticket) => ticket.id === "orange"), false);
  assert.equal(deleted.products[0].ticketColor, "none");
  assert.equal(deleted.orders[0].items[0].ticketColor, "orange");
});

test("permanent product deletion removes menu and inventory data but keeps completed orders", () => {
  const ordered = reduceState(createDefaultState(), sale("before-delete")).state;
  const deleted = reduceState(ordered, { type: "DELETE_PRODUCT", payload: { productId: "vegetable-chop" } }).state;
  assert.equal(deleted.products.some((product) => product.id === "vegetable-chop"), false);
  assert.equal(deleted.inventory.some((row) => row.productId === "vegetable-chop"), false);
  assert.equal(deleted.orders[0].items[0].name, "Vegetable Chop (2)");
});

test("screen scale settings are saved per station and clamped to safe limits", () => {
  const source = createDefaultState();
  const saved = reduceState(source, { type: "UPSERT_STATION", payload: { ...source.stations[1], registerScale: 200, displayScale: 70 } }).state;
  assert.equal(saved.stations[1].registerScale, 125);
  assert.equal(saved.stations[1].displayScale, 80);
});
