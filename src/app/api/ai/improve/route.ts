import { improveRequestSchema } from "@/lib/compare/contract";
import {
  compareAccountRpc,
  compareRpc,
  compareUser,
  json,
  liveRoute,
  readBody,
  requireMasked,
  withCompareBudget,
} from "@/server/compare/live";
import {
  generateImprovedInstructions,
  IMPROVEMENT_COMPLETION_LIMIT,
} from "@/server/compare/provider";

export const maxDuration = 60;

export async function POST(request: Request) {
  return liveRoute(async () => {
    const user = await compareUser();
    const input = await readBody(request, improveRequestSchema);
    requireMasked(input.originalMasked, input.previousMasked, input.wishMasked);
    await compareAccountRpc("compare_account", user);
    await compareRpc("mark_compare_activity", {
      p_user: user.p_user,
      p_activity: "submitted",
    });
    const improvement = await withCompareBudget(
      user.p_user,
      [JSON.stringify(input)],
      IMPROVEMENT_COMPLETION_LIMIT,
      () => generateImprovedInstructions(input, { signal: request.signal }),
    );
    return json(improvement);
  });
}
