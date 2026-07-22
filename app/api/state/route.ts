import { StateActionError } from "@/lib/state-reducer";
import { getStateSnapshot, mutateState } from "@/lib/state-store";
import type { StateAction } from "@/lib/types";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store, no-cache, must-revalidate" };

export async function GET() {
  try {
    return Response.json(await getStateSnapshot(), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load the POS.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  try {
    const action = await request.json() as StateAction;
    if (!action || typeof action.type !== "string") {
      return Response.json({ error: "A valid action is required." }, { status: 400, headers });
    }
    return Response.json(await mutateState(action), { headers });
  } catch (error) {
    if (error instanceof StateActionError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.status, headers });
    }
    const message = error instanceof Error ? error.message : "Unable to save the change.";
    return Response.json({ error: message }, { status: 500, headers });
  }
}
