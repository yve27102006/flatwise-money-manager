import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** null until the Supabase keys are set in .env; the game then stays local only */
export const db = url && key ? createClient(url, key) : null;

export async function currentUser() {
  if (!db) return null;
  const { data } = await db.auth.getSession();
  return data.session?.user ?? null;
}

export async function isPro(id: string) {
  const res = await db?.from("profiles").select("plan").eq("id", id).maybeSingle();
  return res?.data?.plan === "pro";
}
