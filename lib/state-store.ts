import { env } from "cloudflare:workers";
import { createDefaultState } from "./default-state";
import { reduceState } from "./state-reducer";
import type { AppState, MutationResult, StateAction } from "./types";

const STATE_ID = "primary";
const runtimeEnv = env as unknown as { DB?: D1Database };

interface StateRow {
  value: string;
  version: number;
}

function upgradeState(state: AppState): AppState {
  const defaults = createDefaultState(state.updatedAt);
  const defaultImages = new Map(defaults.products.map((product) => [product.id, product.imageUrl]));
  const zelleSettings = state.zelleSettings || defaults.zelleSettings;
  const currentAccount = state.zelleAccounts.find((account) => account.id === zelleSettings.currentAccountId && account.active)
    || state.zelleAccounts.find((account) => account.active);
  return {
    ...state,
    event: {
      ...state.event,
      logoUrl: state.event.logoUrl || defaults.event.logoUrl,
      sidebarLogoUrl: state.event.sidebarLogoUrl || defaults.event.sidebarLogoUrl,
    },
    products: state.products.map((product) => ({
      ...product,
      imageUrl: product.imageUrl || defaultImages.get(product.id) || "",
    })),
    ticketTypes: (state.ticketTypes || defaults.ticketTypes).map((ticket, index) => ({
      ...ticket,
      color: ticket.color || defaults.ticketTypes.find((item) => item.id === ticket.id)?.color || "#6b7280",
      sortOrder: Number.isFinite(ticket.sortOrder) ? ticket.sortOrder : (index + 1) * 10,
    })),
    stations: state.stations.map((station) => ({
      ...station,
      registerScale: Math.max(80, Math.min(125, Math.round(station.registerScale || 100))),
      displayScale: Math.max(80, Math.min(125, Math.round(station.displayScale || 100))),
    })),
    zelleSettings: {
      currentAccountId: currentAccount?.id || "",
      processingFeeEnabled: Boolean(zelleSettings.processingFeeEnabled),
      processingFeeCents: Math.max(0, Math.min(2000, Math.round(zelleSettings.processingFeeCents || 0))),
      switchLog: Array.isArray(zelleSettings.switchLog) ? zelleSettings.switchLog : [],
    },
  };
}

async function ensureStateTable() {
  if (!runtimeEnv.DB) throw new Error("The database binding is unavailable.");
  await runtimeEnv.DB.prepare(
    "CREATE TABLE IF NOT EXISTS llpos_state (id TEXT PRIMARY KEY, value TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL)",
  ).run();
}

async function readRow(): Promise<StateRow> {
  await ensureStateTable();
  let row = await runtimeEnv.DB!.prepare("SELECT value, version FROM llpos_state WHERE id = ?")
    .bind(STATE_ID)
    .first<StateRow>();

  if (!row) {
    const seed = createDefaultState();
    await runtimeEnv.DB!.prepare("INSERT OR IGNORE INTO llpos_state (id, value, version, updated_at) VALUES (?, ?, 1, ?)")
      .bind(STATE_ID, JSON.stringify(seed), seed.updatedAt)
      .run();
    row = await runtimeEnv.DB!.prepare("SELECT value, version FROM llpos_state WHERE id = ?")
      .bind(STATE_ID)
      .first<StateRow>();
  }
  if (!row) throw new Error("The application state could not be initialized.");
  return row;
}

export async function getStateSnapshot(): Promise<{ state: AppState; version: number }> {
  const row = await readRow();
  return { state: upgradeState(JSON.parse(row.value) as AppState), version: Number(row.version) };
}

export async function mutateState(action: StateAction): Promise<{ state: AppState; version: number; result: MutationResult }> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const row = await readRow();
    const source = upgradeState(JSON.parse(row.value) as AppState);
    const { state, result } = reduceState(source, action);

    if (state === source) return { state, version: Number(row.version), result };

    const nextVersion = Number(row.version) + 1;
    const response = await runtimeEnv.DB!.prepare(
      "UPDATE llpos_state SET value = ?, version = ?, updated_at = ? WHERE id = ? AND version = ?",
    )
      .bind(JSON.stringify(state), nextVersion, state.updatedAt, STATE_ID, Number(row.version))
      .run();
    const changes = Number((response.meta as { changes?: number }).changes ?? 0);
    if (changes === 1) return { state, version: nextVersion, result };
  }
  throw new Error("The register was busy processing another sale. Please try again.");
}
