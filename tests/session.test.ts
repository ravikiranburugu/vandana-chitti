// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

// Exercise the installed Auth client and real browser storage. Only HTTP is
// simulated: no hosted project, real credentials or network access is used.
const clients: SupabaseClient[] = [];
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "staff@example.com",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const encode = (part: object) =>
  btoa(JSON.stringify(part))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
const session = () => ({
  access_token: `${encode({ alg: "HS256", typ: "JWT" })}.${encode({
    sub: user.id,
    aud: "authenticated",
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.fictional-signature`,
  refresh_token: "fictional-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  user,
});

async function newPage() {
  vi.resetModules();
  const api = await import("../src/api");
  if (!api.supabase) throw new Error("Test Supabase client was not configured");
  clients.push(api.supabase);
  return { ...api, supabase: api.supabase };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_SUPABASE_URL", "https://session-test.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "fictional-publishable-key");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== "https://session-test.supabase.co")
        throw new Error("Unexpected test origin");
      if (url.pathname === "/auth/v1/token") return Response.json(session());
      if (url.pathname === "/auth/v1/user") return Response.json(user);
      if (url.pathname === "/rest/v1/rpc/current_access")
        return Response.json({ role: "staff", member_id: null });
      if (url.pathname === "/auth/v1/logout")
        return new Response(null, { status: 204 });
      throw new Error(`Unexpected Auth request: ${url.pathname}`);
    }),
  );
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.auth.dispose();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("session persistence across page loads", () => {
  it("restores a signed-in session after a fresh page load and removes it on sign out", async () => {
    const first = await newPage();
    await first.signIn(user.email, "fictional-test-password");
    expect((await first.supabase.auth.getSession()).data.session?.user.id).toBe(
      user.id,
    );
    await first.supabase.auth.dispose();

    const refreshed = await newPage();
    const initial = new Promise<string | null>((resolve) => {
      refreshed.supabase.auth.onAuthStateChange((event, restored) => {
        if (event === "INITIAL_SESSION") resolve(restored?.user.id ?? null);
      });
    });
    expect(await initial).toBe(user.id);
    expect(
      (await refreshed.supabase.auth.getSession()).data.session?.user.id,
    ).toBe(user.id);
    expect((await refreshed.supabase.auth.signOut()).error).toBeNull();
    await refreshed.supabase.auth.dispose();

    const signedOut = await newPage();
    expect(
      (await signedOut.supabase.auth.getSession()).data.session,
    ).toBeNull();
  });
});
