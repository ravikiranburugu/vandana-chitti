import { beforeEach, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  login: vi.fn(),
  update: vi.fn(),
  getUser: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mock.login,
      updateUser: mock.update,
      getUser: mock.getUser,
    },
    rpc: mock.rpc,
  }),
}));
vi.stubEnv("VITE_SUPABASE_URL", "https://test.supabase.co");
vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "publishable-test-key");
const api = await import("../src/api");
beforeEach(() => {
  mock.login.mockReset();
  mock.login.mockResolvedValue({ error: null });
  mock.update.mockReset();
  mock.update.mockResolvedValue({ error: null });
  mock.rpc.mockReset();
  mock.rpc.mockResolvedValue({
    data: { role: "member", member_id: "linked" },
    error: null,
  });
  mock.getUser.mockReset();
  mock.getUser.mockResolvedValue({
    data: { user: { id: "user", phone: "919876543210" } },
    error: null,
  });
});
describe("native Auth credentials and password changes", () => {
  it("uses native phone credentials for members and email credentials for staff", async () => {
    await api.signIn("98765 43210", "member-password", true);
    expect(mock.login).toHaveBeenCalledWith({
      phone: "+919876543210",
      password: "member-password",
    });
    await api.signIn("staff@example.com", "staff-password", false);
    expect(mock.login).toHaveBeenCalledWith({
      email: "staff@example.com",
      password: "staff-password",
    });
  });
  it("hides authentication error details and does not enumerate accounts", async () => {
    mock.login.mockResolvedValue({ error: { message: "No such account" } });
    await expect(api.signIn("9876543210", "password", true)).rejects.toThrow(
      "Check your login ID and password",
    );
  });
  it("checks current access and verifies the current password before updating", async () => {
    await api.changePassword("current-password", "a-new-long-password");
    expect(mock.rpc).toHaveBeenCalledWith("current_access");
    expect(mock.login).toHaveBeenCalledWith({
      phone: "+919876543210",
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
