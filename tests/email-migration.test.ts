import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db: PGlite;
let legacyMember: string;
let newMember: string;
let otherMember: string;
async function login(user: string | null, role = "authenticated") {
  await db.exec(`reset role;set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
}
async function register(
  user: string,
  role: string,
  member: string | null,
  email: string,
) {
  return db.query("select public.register_account($1,$2,$3,$4,$5,$6)", [
    id(1),
    user,
    role,
    member,
    "Account",
    email,
  ]);
}
async function convert(user: string, email: string, actor = id(1)) {
  return db.query("select public.convert_member_email($1,$2,$3)", [
    actor,
    user,
    email,
  ]);
}
async function account(user: string) {
  return (
    await db.query<{
      user_id: string;
      member_id: string;
      identifier: string;
      login_type: string;
      active: boolean;
    }>("select * from public.app_accounts where user_id=$1", [user])
  ).rows[0];
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`,
  );
  for (const file of [
    "001_chitti.sql",
    "20261227082514_staff_member_access.sql",
  ])
    await db.exec(
      readFileSync(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  for (let n = 1; n <= 6; n++)
    await db.query("insert into auth.users(id) values($1)", [id(n)]);
  await db.query("insert into public.admins values($1)", [id(1)]);
  legacyMember = (
    await db.query<{ id: string }>(
      "insert into public.members(name,phone) values('Legacy Member','+919876543210') returning id",
    )
  ).rows[0].id;
  newMember = (
    await db.query<{ id: string }>(
      "insert into public.members(name,phone) values('New Member','+919876543211') returning id",
    )
  ).rows[0].id;
  otherMember = (
    await db.query<{ id: string }>(
      "insert into public.members(name,phone) values('Other Member','+919876543212') returning id",
    )
  ).rows[0].id;
  await login(null, "service_role");
  await register(id(2), "member", legacyMember, "+919876543210");
  await register(id(3), "staff", null, "staff@example.com");
  await register(id(5), "member", otherMember, "+919876543212");
  await db.exec("reset role");
  await db.query(
    "update auth.users set email='staff@example.com',email_confirmed_at=now() where id=$1",
    [id(3)],
  );
  await db.query(
    "update auth.users set email='new@example.com',email_confirmed_at=now() where id=$1",
    [id(4)],
  );
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261227182127_member_email_login.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await login(id(1));
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("additive member email upgrade", () => {
  it("preserves existing accounts and tags phone logins without inventing emails", async () => {
    expect(await account(id(2))).toMatchObject({
      user_id: id(2),
      member_id: legacyMember,
      identifier: "+919876543210",
      login_type: "legacy_phone",
      active: true,
    });
    expect(await account(id(3))).toMatchObject({
      identifier: "staff@example.com",
      login_type: "email",
    });
  });
  it("creates new member email accounts without changing the phone contact", async () => {
    await login(null, "service_role");
    await register(id(4), "member", newMember, " NEW@EXAMPLE.COM ");
    await login(id(1));
    expect(await account(id(4))).toMatchObject({
      identifier: "new@example.com",
      member_id: newMember,
      login_type: "email",
    });
    const phone = (
      await db.query<{ phone: string }>(
        "select phone from public.members where id=$1",
        [newMember],
      )
    ).rows[0].phone;
    expect(phone).toBe("+919876543211");
  });
  it("rejects new phone logins, unconfirmed identities and case-insensitive duplicate email links", async () => {
    await login(null, "service_role");
    await expect(
      register(id(6), "member", null, "+919000000000"),
    ).rejects.toThrow("valid login email");
    await expect(
      register(id(6), "staff", null, "unconfirmed@example.com"),
    ).rejects.toThrow("confirmed email");
    await db.exec("reset role");
    await db.query(
      "update auth.users set email='NEW@example.com',email_confirmed_at=now() where id=$1",
      [id(6)],
    );
    await login(null, "service_role");
    await expect(
      register(id(6), "staff", null, "NEW@example.com"),
    ).rejects.toThrow();
  });
  it("requires the confirmed Auth email before converting the existing linked account", async () => {
    await expect(convert(id(2), "legacy@example.com")).rejects.toThrow(
      "Auth email first",
    );
    await db.exec("reset role");
    await db.query(
      "update auth.users set email='legacy@example.com',email_confirmed_at=now() where id=$1",
      [id(2)],
    );
    await login(null, "service_role");
    await convert(id(2), " LEGACY@EXAMPLE.COM ");
    await convert(id(2), "legacy@example.com");
    await login(id(1));
    expect(await account(id(2))).toMatchObject({
      user_id: id(2),
      member_id: legacyMember,
      identifier: "legacy@example.com",
      login_type: "email",
      active: true,
    });
    const events = (
      await db.query(
        "select * from public.audit where action='account.email_conversion'",
      )
    ).rows;
    expect(events).toHaveLength(1);
    await login(id(2));
    expect(
      (
        await db.query<{ current_access: { role: string; member_id: string } }>(
          "select public.current_access()",
        )
      ).rows[0].current_access,
    ).toEqual({ role: "member", member_id: legacyMember });
  });
  it("denies direct conversion to admin/member/staff browser tokens and preserves member isolation", async () => {
    for (const user of [id(1), id(2), id(3)]) {
      await login(user);
      await expect(convert(id(5), "other@example.com")).rejects.toThrow();
    }
    await login(id(2));
    expect(
      (await db.query<{ id: string }>("select * from public.members")).rows.map(
        (m) => m.id,
      ),
    ).toEqual([legacyMember]);
    expect(
      (await db.query("select * from public.app_accounts")).rows,
    ).toHaveLength(1);
    await expect(
      db.query(
        "update public.app_accounts set identifier='hijack@example.com'",
      ),
    ).rejects.toThrow();
    await login(null, "service_role");
    await expect(convert(id(5), "other@example.com", id(3))).rejects.toThrow(
      "Administrator",
    );
  });
  it("preserves disabled status while converting and does not reactivate account access", async () => {
    await login(id(1));
    await db.query("select public.set_account_active($1,false)", [id(5)]);
    await db.exec("reset role");
    await db.query(
      "update auth.users set email='other@example.com',email_confirmed_at=now() where id=$1",
      [id(5)],
    );
    await login(null, "service_role");
    await convert(id(5), "other@example.com");
    await login(id(1));
    expect((await account(id(5))).active).toBe(false);
    await login(id(5));
    await expect(db.query("select public.current_access()")).rejects.toThrow(
      "no active",
    );
  });
});
