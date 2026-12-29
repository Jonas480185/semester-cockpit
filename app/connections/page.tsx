import { requireUser } from "@/lib/auth";
import { db } from "@/lib/server";
import { ConnectionList, type Grant } from "./list";

export const dynamic = "force-dynamic";
export default async function Connections() {
  const user = await requireUser("/connections");
  const { results } = await db().prepare("SELECT client_id,scope FROM oauth_grants WHERE ownerId=? AND revoked=0").bind(user.id).all();
  return <ConnectionList grants={results as unknown as Grant[]} />;
}
