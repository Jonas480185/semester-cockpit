import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ownerSessionUser, safeReturnTo } from "@/lib/auth";
import { LoginScreen } from "./screen";

export const dynamic = "force-dynamic";
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  const supabase = await supabaseServer();
  const user = await ownerSessionUser(supabase);
  if (user) redirect(safeReturnTo(next));
  return <LoginScreen expired={error === "expired"} />;
}
