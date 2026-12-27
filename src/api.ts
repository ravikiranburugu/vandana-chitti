import { createClient } from "@supabase/supabase-js";
import { emptyState } from "./domain";
import type { State } from "./domain";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase =
  url && key && !url.includes("YOUR-PROJECT")
    ? createClient(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
export async function loadState(): Promise<State> {
  if (!supabase) throw new Error("Database is not configured.");
  const { data: admin, error: accessError } = await supabase
    .from("admins")
    .select("user_id");
  if (accessError) throw accessError;
  if (!admin?.length)
    throw new Error("This account is not an approved administrator.");
  const { data, error } = await supabase.rpc("read_state");
  if (error) throw error;
  return { ...emptyState(), ...data } as State;
}
export async function command(
  action: string,
  payload: Record<string, unknown>,
  requestId: string,
) {
  if (!supabase) throw new Error("Database is not configured.");
  const { error } = await supabase.rpc("admin_command", {
    action,
    payload,
    request_id: requestId,
  });
  if (error) throw error;
}
