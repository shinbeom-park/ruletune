import { z } from "zod";
import {
  compareRpc,
  compareUser,
  json,
  liveRoute,
  readBody,
} from "@/server/compare/live";

export async function POST(request: Request) {
  return liveRoute(async () => {
    const user = await compareUser();
    await readBody(request, z.strictObject({}));
    await compareRpc("mark_compare_activity", {
      p_user: user.p_user,
      p_activity: "copied",
    });
    return json({ ok: true });
  });
}
