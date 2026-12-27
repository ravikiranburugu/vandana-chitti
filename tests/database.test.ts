import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

// Real PostgreSQL engine, with Supabase's auth identities simulated locally.
const admin = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
let db: PGlite;
let gid: string;
let member: string;
let seats: { id: string; number: number }[];
let months: { id: string; number: number }[];
async function cmd(
  action: string,
  payload: Record<string, unknown>,
  id = crypto.randomUUID(),
) {
  return db.query("select public.admin_command($1,$2::jsonb,$3::uuid)", [
    action,
    JSON.stringify(payload),
    id,
  ]);
}
async function count(table: string) {
  return Number(
    (
      await db.query<{ count: number }>(
        `select count(*) as count from public.${table}`,
      )
    ).rows[0].count,
  );
}
async function login(id: string | null, role = "authenticated") {
  await db.exec(`reset role; set role ${role};`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    id ?? "",
  ]);
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`,
  );
  await db.exec(
    readFileSync(
      new URL("../supabase/migrations/001_chitti.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.query("insert into auth.users values ($1),($2)", [admin, other]);
  await db.query("insert into public.admins values ($1)", [admin]);
  await login(admin);
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("database permissions and financial commands", () => {
  it("rejects anonymous and unapproved users, even through direct RPC calls", async () => {
    await login(null, "anon");
    await expect(cmd("member", { name: "Forbidden" })).rejects.toThrow();
    await login(other);
    await expect(cmd("member", { name: "Forbidden" })).rejects.toThrow(
      "Administrator access required",
    );
    await expect(db.query("select public.read_state()")).rejects.toThrow(
      "Administrator access required",
    );
    expect((await db.query("select * from public.members")).rows).toHaveLength(
      0,
    );
    await expect(
      db.query("insert into public.admins values ($1)", [other]),
    ).rejects.toThrow();
    await login(admin);
  });
  it("creates drafts and prevents activation before all seats are filled", async () => {
    await cmd("group", {
      name: "Integration group",
      value: 10000000,
      count: 10,
      start: "2020-02-01",
      before: 500000,
      after: 600000,
      payouts: Array.from({ length: 10 }, (_, i) => (95000 + i * 1000) * 100),
    });
    gid = (await db.query<{ id: string }>("select id from public.groups"))
      .rows[0].id;
    months = (
      await db.query<{ id: string; number: number }>(
        "select id,number from public.months order by number",
      )
    ).rows;
    await expect(cmd("activate", { group_id: gid })).rejects.toThrow(
      "Fill all seats",
    );
    await cmd("member", { name: "Multiple seats", phone: "1234567890" });
    member = (await db.query<{ id: string }>("select id from public.members"))
      .rows[0].id;
    for (let i = 0; i < 10; i++)
      await cmd("seat", { group_id: gid, member_id: member });
    seats = (
      await db.query<{ id: string; number: number }>(
        "select id,number from public.seats order by number",
      )
    ).rows;
    expect(new Set(seats.map((s) => s.id)).size).toBe(10);
    await cmd("remove_seat", { group_id: gid, seat_id: seats[2].id });
    expect(
      (
        await db.query<{ number: number }>(
          "select number from public.seats order by number",
        )
      ).rows.map((s) => s.number),
    ).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    await cmd("seat", { group_id: gid, member_id: member });
    seats = (
      await db.query<{ id: string; number: number }>(
        "select id,number from public.seats order by number",
      )
    ).rows;
    await cmd("activate", { group_id: gid });
    await expect(
      cmd("seat", { group_id: gid, member_id: member }),
    ).rejects.toThrow("Membership is locked");
  });
  it("allows editing an unlocked payout and prevents skipping months or duplicate seat lifts", async () => {
    await cmd("schedule", {
      group_id: gid,
      month_id: months[0].id,
      payout: 9500000,
    });
    await expect(
      cmd("lift", {
        group_id: gid,
        month_id: months[1].id,
        seat_id: seats[0].id,
      }),
    ).rejects.toThrow("month order");
    await cmd("lift", {
      group_id: gid,
      month_id: months[0].id,
      seat_id: seats[0].id,
    });
    await expect(
      cmd("lift", {
        group_id: gid,
        month_id: months[1].id,
        seat_id: seats[0].id,
      }),
    ).rejects.toThrow();
    await expect(
      cmd("schedule", {
        group_id: gid,
        month_id: months[0].id,
        payout: 9900000,
      }),
    ).rejects.toThrow("locked");
  });
  it("uses the higher contribution in the lift month, allows partial payments, and deduplicates retries", async () => {
    const payload = {
      group_id: gid,
      month_id: months[0].id,
      seat_id: seats[0].id,
      kind: "collection",
      amount: 200000,
      date: "2020-02-05",
      method: "UPI",
    };
    const key = crypto.randomUUID();
    await cmd("entry", payload, key);
    await cmd("entry", payload, key);
    expect(await count("entries")).toBe(1);
    await expect(
      cmd("entry", { ...payload, amount: 100000 }, key),
    ).rejects.toThrow("identifier");
    await cmd("entry", { ...payload, amount: 400000 });
    await expect(cmd("entry", { ...payload, amount: 1 })).rejects.toThrow(
      "exceeds",
    );
    await expect(
      cmd("entry", { ...payload, seat_id: seats[1].id, amount: 600000 }),
    ).rejects.toThrow("exceeds");
    await expect(
      cmd("entry", { ...payload, date: "2099-01-01" }),
    ).rejects.toThrow("future");
  });
  it("prevents payouts to another seat and caps actual payout at the scheduled amount", async () => {
    const payload = {
      group_id: gid,
      month_id: months[0].id,
      seat_id: seats[1].id,
      kind: "payout",
      amount: 9500000,
      date: "2020-02-10",
      method: "Bank",
    };
    await expect(cmd("entry", payload)).rejects.toThrow("recipient");
    await cmd("entry", { ...payload, seat_id: seats[0].id });
    await expect(
      cmd("entry", { ...payload, seat_id: seats[0].id, amount: 1 }),
    ).rejects.toThrow("exceeds");
  });
  it("requires correction reasons, reverses once, and denies direct edits to posted records", async () => {
    const entry = (
      await db.query<{ id: string }>(
        "select id from public.entries where amount=200000",
      )
    ).rows[0].id;
    await expect(
      cmd("reverse", { group_id: gid, entry_id: entry, note: " " }),
    ).rejects.toThrow("reason");
    await cmd("reverse", {
      group_id: gid,
      entry_id: entry,
      note: "Incorrect payment",
    });
    await expect(
      cmd("reverse", { group_id: gid, entry_id: entry, note: "Again" }),
    ).rejects.toThrow();
    await expect(
      db.query("update public.entries set amount=1"),
    ).rejects.toThrow();
    await expect(db.query("delete from public.entries")).rejects.toThrow();
    await expect(cmd("complete", { group_id: gid })).rejects.toThrow(
      "Every seat",
    );
    expect(await count("audit")).toBeGreaterThan(10);
  });
  it("returns a coherent full snapshot without exposing data to non-admins", async () => {
    const result = await db.query<{
      read_state: { groups: unknown[]; entries: unknown[] };
    }>("select public.read_state()");
    expect(result.rows[0].read_state.groups).toHaveLength(1);
    expect(result.rows[0].read_state.entries.length).toBe(4);
    await login(other);
    expect((await db.query("select * from public.entries")).rows).toHaveLength(
      0,
    );
    expect((await db.query("select * from public.audit")).rows).toHaveLength(0);
    await login(admin);
  });
  it("rejects cross-group seat references", async () => {
    await cmd("group", {
      name: "Other group",
      value: 20000000,
      count: 10,
      start: "2020-02-01",
      before: 1000000,
      after: 1200000,
      payouts: Array(10).fill(19000000),
    });
    const otherGroup = (
      await db.query<{ id: string }>(
        "select id from public.groups where name='Other group'",
      )
    ).rows[0].id;
    await cmd("seat", { group_id: otherGroup, member_id: member });
    const otherSeat = (
      await db.query<{ id: string }>(
        "select id from public.seats where group_id=$1",
        [otherGroup],
      )
    ).rows[0].id;
    await expect(
      cmd("lift", {
        group_id: gid,
        month_id: months[1].id,
        seat_id: otherSeat,
      }),
    ).rejects.toThrow();
    await expect(
      cmd("entry", {
        group_id: gid,
        month_id: months[0].id,
        seat_id: otherSeat,
        kind: "collection",
        amount: 1,
        date: "2020-02-05",
        method: "Cash",
      }),
    ).rejects.toThrow("Seat not found");
  });
  it("reconciles a full lifecycle and locks the completed group", async () => {
    for (let i = 1; i < 10; i++)
      await cmd("lift", {
        group_id: gid,
        month_id: months[i].id,
        seat_id: seats[i].id,
      });
    await expect(cmd("complete", { group_id: gid })).rejects.toThrow(
      "Settle all payouts",
    );
    const base = { group_id: gid, date: "2020-12-10", method: "Bank" };
    for (let i = 1; i < 10; i++)
      await cmd("entry", {
        ...base,
        kind: "payout",
        month_id: months[i].id,
        seat_id: seats[i].id,
        amount: (95000 + i * 1000) * 100,
      });
    await expect(cmd("complete", { group_id: gid })).rejects.toThrow(
      "Settle all member dues",
    );
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 10; j++) {
        const received = Number(
          (
            await db.query<{ amount: string }>(
              "select coalesce(sum(amount),0) as amount from public.entries where seat_id=$1 and month_id=$2 and kind='collection'",
              [seats[j].id, months[i].id],
            )
          ).rows[0].amount,
        );
        const remaining = (j <= i ? 600000 : 500000) - received;
        if (remaining)
          await cmd("entry", {
            ...base,
            kind: "collection",
            month_id: months[i].id,
            seat_id: seats[j].id,
            amount: remaining,
          });
      }
    await cmd("entry", {
      ...base,
      kind: "funding",
      amount: 10000000,
      note: "Opening float",
    });
    await cmd("entry", {
      ...base,
      kind: "expense",
      amount: 100000,
      note: "Office expense",
    });
    await cmd("complete", { group_id: gid });
    expect(
      (
        await db.query<{ status: string }>(
          "select status from public.groups where id=$1",
          [gid],
        )
      ).rows[0].status,
    ).toBe("completed");
    await expect(
      cmd("entry", { ...base, kind: "funding", amount: 1 }),
    ).rejects.toThrow("active group");
    const entry = (
      await db.query<{ id: string }>(
        "select id from public.entries where group_id=$1 limit 1",
        [gid],
      )
    ).rows[0].id;
    await expect(
      cmd("reverse", {
        group_id: gid,
        entry_id: entry,
        note: "Forbidden after completion",
      }),
    ).rejects.toThrow("active group");
  }, 30000);
});
