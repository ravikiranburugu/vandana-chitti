import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountHandler } from "../supabase/functions/manage-accounts/handler.ts";
import type { Dependencies } from "../supabase/functions/manage-accounts/handler.ts";
import { normalizePhone } from "../src/identity";
const user = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
let deps: Dependencies;
beforeEach(() => {
  deps = {
    authorize: vi.fn().mockResolvedValue(user),
    member: vi.fn().mockResolvedValue({ name: "Linked Member" }),
    account: vi.fn().mockResolvedValue({ user_id: member }),
    create: vi.fn().mockResolvedValue(member),
    link: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    reset: vi.fn().mockResolvedValue(undefined),
    recordReset: vi.fn().mockResolvedValue(undefined),
    active: vi.fn().mockResolvedValue(undefined),
  };
});
function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(
    "https://project.supabase.co/functions/v1/manage-accounts",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-user-token",
        Origin: "https://chitti.example.com",
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(body),
    },
  );
}
const invoke = (request: Request) =>
  accountHandler(deps, ["https://chitti.example.com"])(request);
describe("trusted account-management endpoint", () => {
  it("normalizes phone numbers consistently and rejects invalid ones", () => {
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("+1 (333) 444-5555")).toBe("+13334445555");
    expect(() => normalizePhone("1234")).toThrow();
  });
  it("creates native phone member accounts using the database member name", async () => {
    const response = await invoke(
      post({
        action: "create",
        role: "member",
        member_id: member,
        identifier: "9876543210",
        name: "Untrusted",
        password: "a-long-password",
      }),
    );
    expect(response.status).toBe(201);
    expect(deps.create).toHaveBeenCalledWith(
      {
        name: "Linked Member",
        identifier: "+919876543210",
        member_id: member,
        role: "member",
      },
      "a-long-password",
    );
    expect(deps.link).toHaveBeenCalledWith(
      user,
      member,
      expect.objectContaining({ member_id: member }),
    );
    expect(await response.text()).not.toContain("a-long-password");
  });
  it("creates staff email accounts without permitting an admin role", async () => {
    expect(
      (
        await invoke(
          post({
            action: "create",
            role: "staff",
            identifier: "STAFF@EXAMPLE.COM",
            name: "Office Staff",
            password: "a-long-password",
          }),
        )
      ).status,
    ).toBe(201);
    expect(deps.create).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: "staff@example.com",
        role: "staff",
        member_id: null,
      }),
      "a-long-password",
    );
    expect(
      (
        await invoke(
          post({
            action: "create",
            role: "admin",
            identifier: "bad@example.com",
            password: "a-long-password",
          }),
        )
      ).status,
    ).toBe(400);
  });
  it("denies absent tokens, invalid/non-admin callers and unapproved origins before privileged work", async () => {
    expect((await invoke(post({}, { Authorization: "" }))).status).toBe(401);
    expect(
      (await invoke(post({}, { Origin: "https://evil.example.com" }))).status,
    ).toBe(403);
    vi.mocked(deps.authorize).mockResolvedValue(null);
    expect(
      (
        await invoke(
          post({
            action: "create",
            role: "staff",
            identifier: "bad@example.com",
            name: "Bad",
            password: "a-long-password",
          }),
        )
      ).status,
    ).toBe(403);
    expect(deps.create).not.toHaveBeenCalled();
    expect(deps.reset).not.toHaveBeenCalled();
  });
  it("deletes the newly created Auth account if linking fails, without deleting existing accounts", async () => {
    vi.mocked(deps.link).mockRejectedValue(new Error("duplicate member"));
    const result = await invoke(
      post({
        action: "create",
        role: "member",
        member_id: member,
        identifier: "9876543210",
        password: "a-long-password",
      }),
    );
    expect(result.status).toBe(409);
    expect(deps.remove).toHaveBeenCalledWith(member);
    vi.mocked(deps.create).mockRejectedValue(
      new Error("duplicate Auth identifier"),
    );
    vi.mocked(deps.remove).mockClear();
    await invoke(
      post({
        action: "create",
        role: "member",
        member_id: member,
        identifier: "9876543210",
        password: "a-long-password",
      }),
    );
    expect(deps.remove).not.toHaveBeenCalled();
  });
  it("resets passwords only for managed accounts, records an audit event, and validates access toggles", async () => {
    expect(
      (
        await invoke(
          post({
            action: "reset_password",
            user_id: member,
            password: "a-new-password",
          }),
        )
      ).status,
    ).toBe(200);
    expect(deps.reset).toHaveBeenCalledWith(member, "a-new-password");
    expect(deps.recordReset).toHaveBeenCalledWith(member);
    expect(
      (
        await invoke(
          post({ action: "set_active", user_id: member, active: false }),
        )
      ).status,
    ).toBe(200);
    expect(deps.active).toHaveBeenCalledWith(member, false);
    expect(
      (
        await invoke(
          post({ action: "set_active", user_id: member, active: "false" }),
        )
      ).status,
    ).toBe(400);
    vi.mocked(deps.account).mockResolvedValue(null);
    expect(
      (
        await invoke(
          post({
            action: "reset_password",
            user_id: member,
            password: "a-new-password",
          }),
        )
      ).status,
    ).toBe(400);
  });
  it("handles CORS preflight and rejects malformed requests and weak passwords", async () => {
    expect(
      (
        await invoke(
          new Request("https://project.supabase.co", {
            method: "OPTIONS",
            headers: { Origin: "https://chitti.example.com" },
          }),
        )
      ).status,
    ).toBe(204);
    expect(
      (
        await invoke(
          new Request("https://project.supabase.co", { method: "GET" }),
        )
      ).status,
    ).toBe(405);
    expect(
      (
        await invoke(
          post({
            action: "create",
            role: "staff",
            name: "Staff",
            identifier: "staff@example.com",
            password: "short",
          }),
        )
      ).status,
    ).toBe(400);
    expect(deps.create).not.toHaveBeenCalled();
  });
});
