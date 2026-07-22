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
