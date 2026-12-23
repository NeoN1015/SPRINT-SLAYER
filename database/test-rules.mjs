// Tests the privacy rules in schema.sql on a real Postgres engine, running inside Node.
// Run: npm install && npm test
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema storage;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid',true),'')::uuid $$;
grant usage on schema auth, storage, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text); alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
grant all on storage.objects to authenticated, anon; grant execute on function storage.foldername(text) to authenticated;
create publication supabase_realtime; alter default privileges in schema public grant all on tables to anon, authenticated;`);
const sql = fs.readFileSync("schema.sql", "utf8");
await db.exec(sql);
await db.exec(sql);
console.log("schema runs twice: ok");
const A = "00000000-0000-0000-0000-00000000000a",
  B = "00000000-0000-0000-0000-00000000000b",
  C = "00000000-0000-0000-0000-00000000000c";
for (const u of [A, B, C]) await db.query("insert into auth.users values($1)", [u]);
const as = (u, q, p = [], role = "authenticated") =>
  db
    .transaction(async (t) => {
      await t.exec(`set local role ${role}; set local "request.uid"='${u || ""}'`);
      return await t.query(q, p);
    })
    .catch((e) => ({ err: e.message }));
let bad = 0;
const ok = (n, c) => {
  console.log((c ? "pass " : "FAIL ") + n);
  if (!c) bad++;
};
const ins = (u, s, k = "tasks", id = "t") =>
  as(u, `insert into docs(space,kind,id,data) values($1,$2,$3,'{"title":"x"}')`, [s, k, id]);
ok("A writes own", !(await ins(A, A)).err);
ok("A private role", !(await ins(A, A, "roles", "r")).err);
ok("B cannot write to A", !!(await ins(B, A, "tasks", "z")).err);
ok("B cannot read A", (await as(B, "select * from docs")).rows.length === 0);
ok(
  "B cannot patch A",
  (await as(B, `select patch_doc($1,'tasks','t','{"title":"hack"}') n`, [A])).rows[0].n === 0,
);
ok("B cannot delete A", (await as(B, "delete from docs")).affectedRows === 0);
ok(
  "A patch merges",
  (await as(A, `select patch_doc($1,'tasks','t','{"points":3}') n`, [A])).rows[0].n === 1 &&
    (await as(A, "select data from docs where id='t'")).rows[0].data.title === "x",
);
ok("anon reads nothing", !!(await as("", "select * from docs", [], "anon")).err);
ok("anon cannot call join", !!(await as("", "select join_team('x','y')", [], "anon")).err);
const T = (await as(A, "select create_team('Team','Ann') t")).rows[0].t;
const code = (await as(A, "select code from teams")).rows[0].code;
ok("A writes team", !(await ins(A, T)).err);
ok(
  "B cannot see team",
  (await as(B, "select * from teams")).rows.length === 0 &&
    (await as(B, "select * from docs")).rows.length === 0,
);
ok("B cannot self-add", !!(await as(B, "insert into team_members values($1,$2)", [T, B])).err);
ok("wrong code", /No team/.test((await as(B, "select join_team('NOPE','Bo')")).err || ""));
ok("B joins", !(await as(B, "select join_team($1,$2)", [code.toLowerCase(), "Bo"])).err);
ok(
  "B sees team docs but not A solo or roles",
  (await as(B, "select * from docs")).rows.every((r) => r.space === T) &&
    (await as(B, "select * from docs")).rows.length === 3,
);
ok("B cannot move own doc into A space", !!(await as(B, "update docs set space=$1", [A])).err);
ok(
  "C locked out of team",
  (await as(C, "select * from docs")).rows.length === 0 && !!(await ins(C, T, "tasks", "q")).err,
);
const ph = (u, s) => as(u, `insert into storage.objects(bucket_id,name) values('proof',$1)`, [s + "/a.jpg"]);
ok("A photo own", !(await ph(A, A)).err);
ok("B cannot upload to A", !!(await ph(B, A)).err);
ok("B cannot see A photo", (await as(B, "select * from storage.objects")).rows.length === 0);
ok(
  "team photo shared",
  !(await ph(A, T)).err &&
    (await as(B, "select * from storage.objects")).rows.length === 1 &&
    (await as(C, "select * from storage.objects")).rows.length === 0,
);
await as(B, "select leave_team()");
ok("B out after leaving", (await as(B, "select * from docs")).rows.length === 0);
await as(A, "select leave_team()");
ok(
  "empty team deleted, solo kept",
  (await db.query("select count(*)::int n from teams")).rows[0].n === 0 &&
    (await as(A, "select * from docs")).rows.length === 2,
);
console.log(bad ? bad + " FAILED" : "ALL PASS");
process.exit(bad ? 1 : 0);
