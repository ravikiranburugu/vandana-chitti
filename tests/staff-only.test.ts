import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let db: PGlite;
let member: string;
let before: string;
async function login(user: string | null, role = "authenticated") {
  await db.exec(`reset role; set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    user ?? "",
  ]);
}
async function command(action: string, payload: Record<string, unknown>) {
  return db.query("select public.admin_command($1,$2::jsonb,$3::uuid)", [
    action,
    JSON.stringify(payload),
    crypto.randomUUID(),
  ]);
}
async function register(
  target: string,
  role: string,
  linked: string | null = null,
  actor = id(1),
) {
  return db.query("select public.register_account($1,$2,$3,$4,$5,$6)", [
    actor,
    target,
    role,
    linked,
    "Office Staff",
    `user${target.slice(-1)}@example.com`,
  ]);
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated,anon;
    grant execute on function auth.uid() to authenticated,anon;`);
  for (let n = 1; n <= 6; n++)
    await db.query("insert into auth.users values($1,$2,now())", [
      id(n),
      `user${n}@example.com`,
    ]);
  for (const file of [
    "001_chitti.sql",
    "20261227082514_staff_member_access.sql",
    "20261227182127_member_email_login.sql",
  ])
    await db.exec(
      readFileSync(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
  await db.query("insert into public.admins values($1)", [id(1)]);
  await login(id(1));
  await command("member", { name: "Existing Member", phone: "9876543210" });
  member = (await db.query<{ id: string }>("select id from public.members"))
    .rows[0].id;
  await command("group", {
    name: "Preserved chit",
    value: 10000000,
    count: 10,
    start: "2020-01-01",
    before: 500000,
    after: 600000,
    payouts: Array(10).fill(9500000),
  });
  const group = (await db.query<{ id: string }>("select id from public.groups"))
    .rows[0].id;
  for (let n = 0; n < 10; n++)
    await command("seat", { group_id: group, member_id: member });
  await command("activate", { group_id: group });
  const month = (
    await db.query<{ id: string }>(
      "select id from public.months where number=1",
    )
  ).rows[0].id;
  const seat = (
    await db.query<{ id: string }>("select id from public.seats where number=1")
  ).rows[0].id;
  await command("lift", { group_id: group, month_id: month, seat_id: seat });
  await command("entry", {
    group_id: group,
    month_id: month,
    seat_id: seat,
    kind: "collection",
    amount: 600000,
    date: "2020-01-10",
    method: "Cash",
    reference: "",
    note: "",
  });
  before = JSON.stringify(
    (await db.query("select public.read_state() as state")).rows[0],
  );
  await login(null, "service_role");
  await register(id(2), "staff");
  await register(id(3), "member", member);
  await db.exec("reset role");
  // A legacy phone account must be retired too, without deleting its identity.
  await db
    .query(
      "insert into public.members(name,phone) values('Legacy member','9876543211') returning id",
    )
    .then(async (result) => {
      const legacy = (result.rows[0] as { id: string }).id;
      await db.query(
        "insert into public.app_accounts(user_id,role,member_id,name,identifier,created_by,login_type) values($1,'member',$2,'Legacy member','+919876543211',$3,'legacy_phone')",
        [id(4), legacy, id(1)],
      );
    });
  for (const file of [
    "20261228062433_staff_only_logins.sql",
    "20261230174758_edit_member.sql",
  ])
    await db.exec(
      readFileSync(
        new URL(`../supabase/migrations/${file}`, import.meta.url),
        "utf8",
      ),
    );
}, 30000);
afterAll(async () => {
  await db?.close();
});

describe("current staff-only database permissions", () => {
  it("preserves business history, Auth users and existing staff/admin access", async () => {
    await login(id(1));
    const snapshot = (
      await db.query<{ state: Record<string, unknown[]> }>(
        "select public.read_state() as state",
      )
    ).rows[0].state;
    const original = JSON.parse(before).state;
    for (const key of ["groups", "seats", "months", "lifts", "entries"])
      expect(snapshot[key]).toEqual(original[key]);
    expect(snapshot.members).toContainEqual(
      expect.objectContaining({
        id: member,
        name: "Existing Member",
        phone: "9876543210",
      }),
    );
    expect(
      (
        await db.query<{ access: unknown }>(
          "select public.current_access() as access",
        )
      ).rows[0].access,
    ).toMatchObject({ role: "admin" });
    await db.exec("reset role");
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from auth.users",
        )
      ).rows[0].count,
    ).toBe(6);
    expect(
      (
        await db.query(
          "select role,active from public.app_accounts where role='member'",
        )
      ).rows,
    ).toEqual([
      { role: "member", active: false },
      { role: "member", active: false },
    ]);
    await login(id(2));
    expect(
      (
        await db.query<{ access: unknown }>(
          "select public.current_access() as access",
        )
      ).rows[0].access,
    ).toMatchObject({ role: "staff" });
  });
  it("denies old email and phone member tokens through RPCs and direct table reads", async () => {
    for (const user of [id(3), id(4), id(6)]) {
      await login(user);
      await expect(db.query("select public.current_access()")).rejects.toThrow(
        "Only administrators",
      );
      await expect(db.query("select public.read_state()")).rejects.toThrow();
      await expect(command("member", { name: "Forbidden" })).rejects.toThrow();
      for (const table of [
        "groups",
        "members",
        "seats",
        "months",
        "lifts",
        "entries",
        "audit",
        "app_accounts",
      ])
        expect(
          (await db.query(`select * from public.${table}`)).rows,
        ).toHaveLength(0);
    }
  });
  it("lets staff create a member using only name and phone and assign chit seats", async () => {
    await login(id(2));
    await command("member", { name: "New member", phone: "9123456780" });
    const record = (
      await db.query<{ id: string; name: string; phone: string }>(
        "select * from public.members where name='New member'",
      )
    ).rows[0];
    expect(record).toMatchObject({ name: "New member", phone: "9123456780" });
    await command("group", {
      name: "New draft",
      value: 10000000,
      count: 10,
      start: "2027-01-01",
      before: 500000,
      after: 600000,
      payouts: Array(10).fill(9500000),
    });
    const group = (
      await db.query<{ id: string }>(
        "select id from public.groups where name='New draft'",
      )
    ).rows[0].id;
    await command("seat", { group_id: group, member_id: record.id });
    await command("seat", { group_id: group, member_id: record.id });
    expect(
      (
        await db.query("select * from public.seats where member_id=$1", [
          record.id,
        ])
      ).rows,
    ).toHaveLength(2);
    await db.exec("reset role");
    expect(
      (
        await db.query<{ count: number }>(
          "select count(*)::int as count from auth.users",
        )
      ).rows[0].count,
    ).toBe(6);
  });
  it("rejects member registration, conversion and reactivation even outside the frontend", async () => {
    await login(null, "service_role");
    await expect(register(id(5), "member", member)).rejects.toThrow(
      "Only staff logins",
    );
    await expect(register(id(5), "staff", member)).rejects.toThrow(
      "Only staff logins",
    );
    await expect(
      db.query("select public.convert_member_email($1,$2,'new@example.com')", [
        id(1),
        id(4),
      ]),
    ).rejects.toThrow();
    await login(id(1));
    await expect(
      db.query("select public.set_account_active($1,true)", [id(3)]),
    ).rejects.toThrow("Staff account not found");
    await expect(
      db.query("select public.record_account_reset($1)", [id(3)]),
    ).rejects.toThrow();
    await db.exec("reset role");
    await expect(
      db.query("update public.app_accounts set active=true where user_id=$1", [
        id(3),
      ]),
    ).rejects.toThrow("staff_only_active_accounts");
  });
  it("keeps staff creation, disable/enable, audit and administrator boundaries working", async () => {
    await login(null, "service_role");
    await expect(register(id(5), "staff", null, id(2))).rejects.toThrow(
      "Administrator access required",
    );
    await register(id(5), "staff");
    await login(id(2));
    await expect(
      db.query("select public.set_account_active($1,false)", [id(5)]),
    ).rejects.toThrow("Administrator access required");
    await expect(register(id(6), "staff")).rejects.toThrow();
    await login(id(1));
    await db.query("select public.record_account_reset($1)", [id(5)]);
    await db.query("select public.set_account_active($1,false)", [id(5)]);
    await login(id(5));
    await expect(db.query("select public.read_state()")).rejects.toThrow();
    expect((await db.query("select * from public.members")).rows).toHaveLength(
      0,
    );
    await login(id(1));
    await db.query("select public.set_account_active($1,true)", [id(5)]);
    await login(id(5));
    expect(
      (
        await db.query<{ access: unknown }>(
          "select public.current_access() as access",
        )
      ).rows[0].access,
    ).toMatchObject({ role: "staff" });
  });

  it("edits contact information without changing seats, payments or Auth users and audits before/after", async () => {
    await login(id(1));
    const financialBefore = (
      await db.query<{ state: Record<string, unknown[]> }>(
        "select public.read_state() as state",
      )
    ).rows[0].state;
    const request = crypto.randomUUID();
    const payload = {
      member_id: member,
      name: "  Corrected Member  ",
      phone: " 9123456789 ",
    };
    const run = () =>
      db.query(
        "select public.admin_command('update_member',$1::jsonb,$2::uuid)",
        [JSON.stringify(payload), request],
      );
    await run();
    await run();
    expect(
      (
        await db.query("select name,phone from public.members where id=$1", [
          member,
        ])
      ).rows,
    ).toEqual([{ name: "Corrected Member", phone: "9123456789" }]);
    const snapshot = (
      await db.query<{ state: Record<string, unknown[]> }>(
        "select public.read_state() as state",
      )
    ).rows[0].state;
    for (const key of ["groups", "seats", "months", "lifts", "entries"])
      expect(snapshot[key]).toEqual(financialBefore[key]);
    await db.exec("reset role");
    expect(
      (await db.query("select count(*)::int as count from auth.users")).rows,
    ).toEqual([{ count: 6 }]);
    await login(id(1));
    const audit = (
      await db.query<{ details: unknown }>(
        "select details from public.audit where action='member.update' and details->>'member_id'=$1",
        [member],
      )
    ).rows;
    expect(audit).toEqual([
      {
        details: {
          member_id: member,
          before: { name: "Existing Member", phone: "9876543210" },
          after: { name: "Corrected Member", phone: "9123456789" },
        },
      },
    ]);
    await expect(
      db.query(
        "select public.admin_command('update_member',$1::jsonb,$2::uuid)",
        [JSON.stringify({ ...payload, name: "Different" }), request],
      ),
    ).rejects.toThrow("Request identifier already used");
    await login(id(2));
    await command("update_member", {
      member_id: member,
      name: "Staff correction",
      phone: "",
    });
    expect(
      (await db.query("select phone from public.members where id=$1", [member]))
        .rows,
    ).toEqual([{ phone: "" }]);
  });

  it("rejects invalid member edits and stale/unauthorized access without recording a write", async () => {
    await login(id(2));
    const count = async () =>
      (
        await db.query(
          "select count(*)::int as count from public.audit where action='member.update'",
        )
      ).rows[0];
    const initial = await count();
    for (const payload of [
      { member_id: member, name: " ", phone: "" },
      { member_id: member, name: "x".repeat(121), phone: "" },
      { member_id: member, name: "Name", phone: "x".repeat(31) },
      { member_id: id(99), name: "Name", phone: "" },
    ])
      await expect(command("update_member", payload)).rejects.toThrow();
    expect(await count()).toEqual(initial);
    for (const user of [id(3), id(4), id(6)]) {
      await login(user);
      await expect(
        command("update_member", { member_id: member, name: "Forbidden" }),
      ).rejects.toThrow("Business management access required");
    }
    await login(id(2));
    await expect(
      db.query("update public.members set name='Bypass' where id=$1", [member]),
    ).rejects.toThrow();
    await login(null, "anon");
    await expect(
      command("update_member", { member_id: member, name: "Anonymous" }),
    ).rejects.toThrow();
  });
});
