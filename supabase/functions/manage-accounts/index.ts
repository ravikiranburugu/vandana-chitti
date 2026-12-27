import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { accountHandler } from "./handler.ts";
const url = Deno.env.get("SUPABASE_URL")!;
const key = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const service = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
Deno.serve(async (request: Request) => {
  const caller = createClient(url, key, {
    global: {
      headers: { Authorization: request.headers.get("Authorization") ?? "" },
    },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const ensure = (error: unknown) => {
    if (error) throw new Error("Provider operation failed");
  };
  return accountHandler(
    {
      async authorize(token) {
        const { data, error } = await caller.auth.getUser(token);
        if (error || !data.user) return null;
        const result = await caller
          .from("admins")
          .select("user_id")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (result.error || !result.data) return null;
        return data.user.id;
      },
      async member(id) {
        const { data, error } = await caller
          .from("members")
          .select("name")
          .eq("id", id)
          .maybeSingle();
        ensure(error);
        return data;
      },
      async account(id) {
        const { data, error } = await caller
          .from("app_accounts")
          .select("user_id,role,identifier,login_type")
          .eq("user_id", id)
          .maybeSingle();
        ensure(error);
        return data;
      },
      async create(input, password) {
        const { data, error } = await service.auth.admin.createUser({
          email: input.identifier,
          email_confirm: true,
          password,
        });
        ensure(error);
        if (!data.user) throw new Error("User creation failed");
        return data.user.id;
      },
      async link(actor, id, input) {
        const { error } = await service.rpc("register_account", {
          actor,
          target: id,
          account_role: input.role,
          member: input.member_id,
          display_name: input.name,
          login_identifier: input.identifier,
        });
        ensure(error);
      },
      async remove(id) {
        const { error } = await service.auth.admin.deleteUser(id);
        ensure(error);
      },
      async reset(id, password) {
        const { error } = await service.auth.admin.updateUserById(id, {
          password,
        });
        ensure(error);
      },
      async recordReset(id) {
        const { error } = await caller.rpc("record_account_reset", {
          target: id,
        });
        ensure(error);
      },
      async active(id, enabled) {
        const { error } = await caller.rpc("set_account_active", {
          target: id,
          enabled,
        });
        ensure(error);
      },
      async setEmail(id, email) {
        const { error } = await service.auth.admin.updateUserById(id, {
          email,
          email_confirm: true,
        });
        ensure(error);
      },
      async linkEmail(actor, id, email) {
        const { error } = await service.rpc("convert_member_email", {
          actor,
          target: id,
          login_email: email,
        });
        ensure(error);
      },
    },
    allowed,
  )(request);
});
