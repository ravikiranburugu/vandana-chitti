import { createClient } from "@supabase/supabase-js";
import { emptyState } from "./domain";
import type { State } from "./domain";
import { checkPassword, normalizePhone } from "./identity";
import type { Access, Account } from "./identity";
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
  const { data, error } = await supabase.rpc("read_state");
  if (error) throw error;
  return { ...emptyState(), ...data } as State;
}
export async function loadAccess(): Promise<Access> {
  if (!supabase) throw new Error("Database is not configured.");
  const { data, error } = await supabase.rpc("current_access");
  if (error) throw error;
  return data as Access;
}
export async function listAccounts(): Promise<Account[]> {
  if (!supabase) throw new Error("Database is not configured.");
  const { data, error } = await supabase
    .from("app_accounts")
    .select("user_id,role,member_id,name,identifier,active,created_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as Account[];
}
export async function manageAccount(payload: Record<string, unknown>) {
  if (!supabase) throw new Error("Database is not configured.");
  const { data, error } = await supabase.functions.invoke("manage-accounts", {
    body: payload,
  });
  if (error) {
    // FunctionsHttpError has a Response context. Only expose the endpoint's deliberate error message.
    const context = "context" in error ? error.context : undefined;
    if (context instanceof Response) {
      const detail = await context.json().catch(() => null);
      if (detail?.error) throw new Error(detail.error);
    }
    throw error;
  }
  return data;
}
export async function signIn(
  identifier: string,
  password: string,
  member: boolean,
) {
  if (!supabase) throw new Error("Database is not configured.");
  const credentials = member
    ? { phone: normalizePhone(identifier), password }
    : { email: identifier.trim(), password };
  const { error } = await supabase.auth.signInWithPassword(credentials);
  if (error)
    throw new Error("Unable to sign in. Check your login ID and password.");
}
export async function changePassword(current: string, password: string) {
  if (!supabase) throw new Error("Database is not configured.");
  checkPassword(password);
  await loadAccess();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("Please sign in again.");
  const phone = data.user.phone ?? "";
  const credentials = data.user.email
    ? { email: data.user.email, password: current }
    : {
        phone: normalizePhone(phone.startsWith("+") ? phone : `+${phone}`),
        password: current,
      };
  const { error: authError } =
    await supabase.auth.signInWithPassword(credentials);
  if (authError) throw new Error("Current password is incorrect.");
  const { error: updateError } = await supabase.auth.updateUser({
    password,
    current_password: current,
  });
  if (updateError) throw updateError;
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
