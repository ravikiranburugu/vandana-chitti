import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  login: vi.fn(),
  update: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mock.login,
      updateUser: mock.update,
      getUser: mock.getUser,
      signOut: mock.signOut,
    },
    rpc: mock.rpc,
  }),
}));
vi.stubEnv("VITE_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publishable-test-key");
const api = await import("../src/api");
beforeEach(() => {
  mock.signOut.mockReset();
  mock.signOut.mockResolvedValue({ error: null });
  mock.login.mockReset();
  mock.login.mockResolvedValue({ error: null });
  mock.update.mockReset();
  mock.update.mockResolvedValue({ error: null });
  mock.rpc.mockReset();
  mock.rpc.mockResolvedValue({
    data: { role: "staff", member_id: null },
    error: null,
  });
  mock.getUser.mockReset();
  mock.getUser.mockResolvedValue({
    data: { user: { id: "user", email: "member@example.com" } },
    error: null,
  });
});
describe("native Auth credentials and password changes", () => {
  it("rejects legacy member roles and signs out an otherwise valid Auth identity", async () => {
    mock.rpc.mockResolvedValue({
      data: { role: "member", member_id: "linked" },
      error: null,
    });
    await expect(api.loadAccess()).rejects.toThrow("Only administrators");
    await expect(
      api.signIn("member@example.com", "a-long-password"),
    ).rejects.toThrow("Only administrators");
    expect(mock.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("requires an email identity before changing a staff password", async () => {
    mock.getUser.mockResolvedValue({
      data: { user: { id: "user", phone: "919876543210" } },
      error: null,
    });
    await expect(
      api.changePassword("current-password", "a-new-long-password"),
    ).rejects.toThrow("staff login email");
    expect(mock.login).not.toHaveBeenCalled();
    expect(mock.update).not.toHaveBeenCalled();
  });
  it("normalizes email credentials for administrator and staff sign-in", async () => {
    await api.signIn(" MEMBER@EXAMPLE.COM ", "member-password");
    expect(mock.login).toHaveBeenCalledWith({
      email: "member@example.com",
      password: "member-password",
    });
    await api.signIn("staff@example.com", "staff-password");
    expect(mock.login).toHaveBeenCalledWith({
      email: "staff@example.com",
      password: "staff-password",
    });
  });
  it("hides authentication error details and does not enumerate accounts", async () => {
    mock.login.mockResolvedValue({ error: { message: "No such account" } });
    await expect(api.signIn("member@example.com", "password")).rejects.toThrow(
      "Check your login ID and password",
    );
  });
  it("checks current access and verifies the current password before updating", async () => {
    await api.changePassword("current-password", "a-new-long-password");
    expect(mock.rpc).toHaveBeenCalledWith("current_access");
    expect(mock.login).toHaveBeenCalledWith({
      email: "member@example.com",
      password: "current-password",
    });
    expect(mock.update).toHaveBeenCalledWith({
      password: "a-new-long-password",
      current_password: "current-password",
    });
  });
  it("does not update the password when reauthentication fails or the account is disabled", async () => {
    mock.login.mockResolvedValue({ error: { message: "Invalid" } });
    await expect(
      api.changePassword("wrong", "a-new-long-password"),
    ).rejects.toThrow("Current password");
    expect(mock.update).not.toHaveBeenCalled();
    mock.rpc.mockResolvedValue({ data: null, error: new Error("Disabled") });
    await expect(
      api.changePassword("correct", "a-new-long-password"),
    ).rejects.toThrow("Disabled");
    expect(mock.update).not.toHaveBeenCalled();
  });
});
