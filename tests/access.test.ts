import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
const ids = {
  admin: "00000000-0000-4000-8000-000000000001",
  staff: "00000000-0000-4000-8000-000000000002",
  alice: "00000000-0000-4000-8000-000000000003",
  bob: "00000000-0000-4000-8000-000000000004",
  unlinked: "00000000-0000-4000-8000-000000000005",
};
let db: PGlite;
let group: string;
let otherGroup: string;
let aliceMember: string;
let bobMember: string;
let aliceSeats: string[];
let bobSeat: string;
let month: string;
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
async function rows<T>(table: string) {
  return (await db.query<T>(`select * from public.${table}`)).rows;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon; create role authenticated; create role service_role; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`,
  );
  await db.exec(
    readFileSync(
      new URL("../supabase/migrations/001_chitti.sql", import.meta.url),
      "utf8",
    ),
  );
  for (const id of Object.values(ids))
    await db.query("insert into auth.users values ($1)", [id]);
  await db.query("insert into public.admins values ($1)", [ids.admin]);
  // Existing business data and admin identity must survive the upgrade.
  await login(ids.admin);
  await command("member", { name: "Alice", phone: "9876543210" });
  await command("member", { name: "Bob", phone: "9876543211" });
  const members = await rows<{ id: string; name: string }>("members");
  aliceMember = members.find((m) => m.name === "Alice")!.id;
  bobMember = members.find((m) => m.name === "Bob")!.id;
  const config = {
    value: 10000000,
    count: 10,
    start: "2020-01-01",
    before: 500000,
    after: 600000,
    payouts: Array(10).fill(9500000),
  };
  await command("group", { ...config, name: "Shared group" });
  await command("group", { ...config, name: "Bob-only group" });
  const groups = await rows<{ id: string; name: string }>("groups");
  group = groups.find((g) => g.name === "Shared group")!.id;
  otherGroup = groups.find((g) => g.name === "Bob-only group")!.id;
  for (let i = 0; i < 10; i++) {
    await command("seat", {
      group_id: group,
      member_id: i < 2 ? aliceMember : bobMember,
    });
    await command("seat", { group_id: otherGroup, member_id: bobMember });
  }
  await command("activate", { group_id: group });
  await command("activate", { group_id: otherGroup });
  const seats = await rows<{ id: string; member_id: string; group_id: string }>(
    "seats",
  );
  aliceSeats = seats
    .filter((s) => s.member_id === aliceMember)
    .map((s) => s.id);
  bobSeat = seats.find(
    (s) => s.member_id === bobMember && s.group_id === group,
  )!.id;
  month = (
    await db.query<{ id: string }>(
      "select id from public.months where group_id=$1 and number=1",
      [group],
    )
  ).rows[0].id;
  await command("lift", {
    group_id: group,
    month_id: month,
    seat_id: aliceSeats[0],
  });
  for (const seat of [aliceSeats[0], bobSeat])
    await command("entry", {
      group_id: group,
      month_id: month,
      seat_id: seat,
      kind: "collection",
      amount: 200000,
      date: "2020-01-05",
      method: "Cash",
    });
  await command("entry", {
    group_id: group,
    kind: "expense",
    amount: 100000,
    date: "2020-01-05",
    method: "Bank",
    note: "Private business expense",
  });
  await db.exec("reset role");
  await db.exec(
    readFileSync(
      new URL(
        "../supabase/migrations/20261227082514_staff_member_access.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await login(null, "service_role");
  for (const [target, role, member, name, identifier] of [
    [ids.staff, "staff", null, "Staff", "staff@example.com"],
    [ids.alice, "member", aliceMember, "Alice", "+919876543210"],
    [ids.bob, "member", bobMember, "Bob", "+919876543211"],
  ]) {
    await db.query("select public.register_account($1,$2,$3,$4,$5,$6)", [
      ids.admin,
      target,
      role,
      member,
      name,
      identifier,
    ]);
  }
  await db.exec(
    "reset role; alter table auth.users add column email text, add column email_confirmed_at timestamptz;",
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
  await login(ids.admin);
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("staff and member isolation after upgrade", () => {
  it("preserves the existing admin and business data", async () => {
    const access = await db.query<{ current_access: { role: string } }>(
      "select public.current_access()",
    );
    expect(access.rows[0].current_access.role).toBe("admin");
    expect(await rows("groups")).toHaveLength(2);
    expect(await rows("app_accounts")).toHaveLength(3);
  });
  it("allows staff financial operations but blocks account creation and privilege escalation", async () => {
    await login(ids.staff);
    expect(
      (
        await db.query<{ current_access: { role: string } }>(
          "select public.current_access()",
        )
      ).rows[0].current_access.role,
    ).toBe("staff");
    expect(await rows("groups")).toHaveLength(2);
    await command("entry", {
      group_id: group,
      month_id: month,
      seat_id: aliceSeats[1],
      kind: "collection",
      amount: 100000,
      date: "2020-01-05",
      method: "Cash",
    });
    await expect(
      db.query("select public.register_account($1,$2,$3,$4,$5,$6)", [
        ids.staff,
        ids.unlinked,
        "staff",
        null,
        "Bad",
        "bad@example.com",
      ]),
    ).rejects.toThrow();
    await expect(
      db.query("insert into public.admins values ($1)", [ids.staff]),
    ).rejects.toThrow();
    await expect(
      db.query("update public.app_accounts set role='staff'"),
    ).rejects.toThrow();
    await expect(
      db.query("select public.set_account_active($1,false)", [ids.alice]),
    ).rejects.toThrow("Administrator");
    expect(
      (await rows<{ action: string }>("audit")).some((a) =>
        a.action.startsWith("account."),
      ),
    ).toBe(false);
  });
  it("restricts member snapshots AND direct table reads to their own records", async () => {
    await login(ids.alice);
    expect((await rows<{ id: string }>("members")).map((m) => m.id)).toEqual([
      aliceMember,
    ]);
    expect((await rows<{ id: string }>("groups")).map((g) => g.id)).toEqual([
      group,
    ]);
    expect(await rows("seats")).toHaveLength(2);
    expect(await rows("months")).toHaveLength(10);
    expect(await rows("lifts")).toHaveLength(1);
    expect(await rows("audit")).toHaveLength(0);
    expect(
      (await rows<{ seat_id: string; kind: string }>("entries")).every(
        (e) => aliceSeats.includes(e.seat_id) && e.kind === "collection",
      ),
    ).toBe(true);
    const snapshot = (
      await db.query<{
        read_state: {
          seats: { id: string }[];
          members: { id: string }[];
          entries: { seat_id: string }[];
          audit: unknown[];
        };
      }>("select public.read_state()")
    ).rows[0].read_state;
    expect(snapshot.seats).toHaveLength(2);
    expect(snapshot.members).toHaveLength(1);
    expect(snapshot.audit).toHaveLength(0);
    expect(snapshot.entries).toHaveLength(2);
    expect(
      (
        await db.query("select * from public.entries where seat_id=$1", [
          bobSeat,
        ])
      ).rows,
    ).toHaveLength(0);
    expect(
      (await db.query("select * from public.groups where id=$1", [otherGroup]))
        .rows,
    ).toHaveLength(0);
  });
  it("denies all member writes, legacy financial RPCs, and role/user-management APIs", async () => {
    await expect(command("member", { name: "Injected" })).rejects.toThrow(
      "management access",
    );
    await expect(
      command("entry", {
        group_id: group,
        month_id: month,
        seat_id: bobSeat,
        kind: "collection",
        amount: 1,
        date: "2020-01-05",
        method: "Cash",
      }),
    ).rejects.toThrow();
    await expect(
      db.query("select private.business_command($1,$2::jsonb,$3::uuid)", [
        "member",
        '{"name":"Injected"}',
        crypto.randomUUID(),
      ]),
    ).rejects.toThrow();
    await expect(
      db.query("insert into public.members(name) values ('Injected')"),
    ).rejects.toThrow();
    await expect(
      db.query("select public.set_account_active($1,false)", [ids.staff]),
    ).rejects.toThrow();
    await expect(
      db.query("select public.record_account_reset($1)", [ids.staff]),
    ).rejects.toThrow();
  });
  it("immediately removes business access from disabled members and staff despite existing JWTs", async () => {
    await login(ids.admin);
    await db.query("select public.set_account_active($1,false)", [ids.alice]);
    await db.query("select public.set_account_active($1,false)", [ids.staff]);
    for (const id of [ids.alice, ids.staff]) {
      await login(id);
      expect(await rows("groups")).toHaveLength(0);
      expect(await rows("entries")).toHaveLength(0);
      await expect(db.query("select public.current_access()")).rejects.toThrow(
        "no active",
      );
      await expect(db.query("select public.read_state()")).rejects.toThrow(
        "no active",
      );
      await expect(command("member", { name: "Blocked" })).rejects.toThrow();
    }
    await login(ids.admin);
    await db.query("select public.set_account_active($1,true)", [ids.alice]);
    await login(ids.alice);
    expect(await rows("groups")).toHaveLength(1);
  });
  it("does not expose Alice to Bob, and rejects unlinked and anonymous accounts", async () => {
    await login(ids.bob);
    expect((await rows<{ id: string }>("members")).map((m) => m.id)).toEqual([
      bobMember,
    ]);
    expect(await rows("groups")).toHaveLength(2);
    expect(
      (await rows<{ seat_id: string }>("entries")).every(
        (e) => !aliceSeats.includes(e.seat_id),
      ),
    ).toBe(true);
    await login(ids.unlinked);
    await expect(db.query("select public.read_state()")).rejects.toThrow();
    expect(await rows("groups")).toHaveLength(0);
    await login(null, "anon");
    await expect(db.query("select public.current_access()")).rejects.toThrow();
    await expect(db.query("select public.read_state()")).rejects.toThrow();
  });
});
