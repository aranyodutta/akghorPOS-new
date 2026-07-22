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
  return { state: JSON.parse(row.value) as AppState, version: Number(row.version) };
}

export async function mutateState(action: StateAction): Promise<{ state: AppState; version: number; result: MutationResult }> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const row = await readRow();
    const source = JSON.parse(row.value) as AppState;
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
