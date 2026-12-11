import { compareAlertPreferenceSchema } from "@/lib/compare/contract";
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
    const { optIn } = await readBody(request, compareAlertPreferenceSchema);
    return json(
      await compareAccountRpc("set_compare_alerts", {
        ...user,
        p_opt_in: optIn,
      }),
    );
  });
}
