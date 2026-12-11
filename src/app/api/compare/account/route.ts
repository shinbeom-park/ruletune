import { connection } from "next/server";
import {
  compareAccountRpc,
  compareUser,
  json,
  liveRoute,
} from "@/server/compare/live";

export async function GET() {
  await connection();
  return liveRoute(async () => {
    const user = await compareUser();
    const account = await compareAccountRpc("compare_account", user);
    return json({ ...account, historyKey: user.p_user });
  });
}
