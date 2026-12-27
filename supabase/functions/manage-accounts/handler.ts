import { checkPassword, normalizeEmail } from "../_shared/identity.ts";
export type AccountInput = {
  role: "staff" | "member";
  member_id: string | null;
  name: string;
  identifier: string;
};
export type Dependencies = {
  authorize: (token: string) => Promise<string | null>;
  member: (id: string) => Promise<{ name: string } | null>;
  account: (
    id: string,
  ) => Promise<{
    user_id: string;
    role: string;
    identifier: string;
    login_type: string;
  } | null>;
  create: (input: AccountInput, password: string) => Promise<string>;
  link: (actor: string, id: string, input: AccountInput) => Promise<void>;
  remove: (id: string) => Promise<void>;
  reset: (id: string, password: string) => Promise<void>;
  recordReset: (id: string) => Promise<void>;
  active: (id: string, enabled: boolean) => Promise<void>;
  setEmail: (id: string, email: string) => Promise<void>;
  linkEmail: (actor: string, id: string, email: string) => Promise<void>;
};
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
class InputError extends Error {}
export function accountHandler(deps: Dependencies, allowedOrigins: string[]) {
  return async function (request: Request): Promise<Response> {
    const origin = request.headers.get("Origin");
    const permitted = !origin || allowedOrigins.includes(origin);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    if (origin && permitted) headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] =
      "authorization, apikey, content-type, x-client-info";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    const reply = (status: number, body: Record<string, unknown>) =>
      new Response(JSON.stringify(body), { status, headers });
    if (!permitted) return reply(403, { error: "Origin is not allowed." });
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply(405, { error: "Use POST." });
    const bearer = request.headers
      .get("Authorization")
      ?.match(/^Bearer (\S+)$/i)?.[1];
    if (!bearer) return reply(401, { error: "Sign in as an administrator." });
    try {
      // Verify the JWT with Auth, then check the current database admin allowlist.
      const actor = await deps.authorize(bearer);
      if (!actor)
        return reply(403, { error: "Administrator access required." });
      if (Number(request.headers.get("Content-Length") ?? 0) > 8192)
        return reply(413, { error: "Request is too large." });
      const text = await request.text();
      if (text.length > 8192)
        return reply(413, { error: "Request is too large." });
      let input: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
          throw new Error();
        input = parsed as Record<string, unknown>;
      } catch {
        throw new InputError("Invalid request body.");
      }
      if (input.action === "create") {
        if (input.role !== "staff" && input.role !== "member")
          throw new InputError("Choose staff or member access.");
        if (typeof input.password !== "string")
          throw new InputError("Password is required.");
        try {
          checkPassword(input.password);
        } catch (e) {
          throw new InputError((e as Error).message);
        }
        let name: string;
        let identifier: string;
        try {
          identifier = normalizeEmail(String(input.identifier ?? ""));
        } catch (e) {
          throw new InputError((e as Error).message);
        }
        let member_id: string | null = null;
        if (input.role === "member") {
          if (!uuid(input.member_id))
            throw new InputError("Select a member record.");
          const member = await deps.member(input.member_id);
          if (!member) throw new InputError("Member record not found.");
          name = member.name;
          member_id = input.member_id;
        } else {
          name = String(input.name ?? "").trim();
          if (!name || name.length > 120)
            throw new InputError("Enter a staff name and valid email address.");
        }
        const account: AccountInput = {
          name,
          identifier,
          role: input.role,
          member_id,
        };
        const id = await deps.create(account, input.password);
        try {
          await deps.link(actor, id, account);
        } catch {
          try {
            await deps.remove(id);
          } catch {
            return reply(500, {
              error:
                "Account linking failed and cleanup could not be confirmed. Contact the project administrator before retrying.",
            });
          }
          return reply(409, {
            error:
              "Account could not be linked. A login may already exist for this member or identifier. Reload the account list before retrying.",
          });
        }
        return reply(201, { user_id: id });
      }
      if (!uuid(input.user_id))
        throw new InputError("Choose a managed account.");
      const managed = await deps.account(input.user_id);
      if (!managed) throw new InputError("Managed account not found.");
      if (input.action === "set_member_email") {
        if (managed.role !== "member")
          throw new InputError(
            "Choose a member account that needs a login email.",
          );
        let email: string;
        try {
          email = normalizeEmail(String(input.identifier ?? ""));
        } catch (e) {
          throw new InputError((e as Error).message);
        }
        if (managed.login_type === "email") {
          if (managed.identifier === email) return reply(200, { ok: true });
          throw new InputError("This member already has an email login.");
        }
        if (managed.login_type !== "legacy_phone")
          throw new InputError("This account cannot be converted.");
        await deps.setEmail(input.user_id, email);
        try {
          await deps.linkEmail(actor, input.user_id, email);
        } catch {
          return reply(500, {
            error:
              "Email updated in Auth, but the account registry update could not be confirmed. Reload accounts and retry the same email; do not recreate or delete the member account.",
          });
        }
        return reply(200, { ok: true });
      }
      if (input.action === "set_active") {
        if (typeof input.active !== "boolean")
          throw new InputError("Choose an access status.");
        await deps.active(input.user_id, input.active);
        return reply(200, { ok: true });
      }
      if (input.action === "reset_password") {
        if (typeof input.password !== "string")
          throw new InputError("Password is required.");
        try {
          checkPassword(input.password);
        } catch (e) {
          throw new InputError((e as Error).message);
        }
        await deps.reset(input.user_id, input.password);
        try {
          await deps.recordReset(input.user_id);
        } catch {
          return reply(500, {
            error:
              "Password changed, but its audit entry failed. Contact the administrator; do not assume the previous password still works.",
          });
        }
        return reply(200, { ok: true });
      }
      throw new InputError("Unknown account action.");
    } catch (error) {
      if (error instanceof InputError)
        return reply(400, { error: error.message });
      // Do not log requests, Auth credentials, provider response bodies, or passwords.
      return reply(500, {
        error:
          "Account operation failed. Check for an existing login and verify the function configuration before retrying.",
      });
    }
  };
}
