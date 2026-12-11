import { compareReceiptSchema } from "@/lib/compare/contract";
import {
  compareAccountRpc,
  compareUser,
  json,
  liveRoute,
  readBody,
} from "@/server/compare/live";

export async function POST(request: Request) {
  return liveRoute(async () => {
    const user = await compareUser();
    const receipt = await readBody(request, compareReceiptSchema);
    const account = await compareAccountRpc("ack_compare_turn", {
      ...user,
      p_request: receipt.requestId,
      p_attempt: receipt.attemptId,
    });
    if (account.remaining === 0) {
      const current = await compareUser();
      if (current.p_free > user.p_free) {
        return json(await compareAccountRpc("compare_account", current));
      }
    }
    return json(account);
  });
}
