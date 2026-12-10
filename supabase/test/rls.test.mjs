// Runs supabase/schema.sql against a real Postgres with a minimal Supabase
// auth stub, then exercises the RLS policies and RPCs as different users.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import fs from 'fs';
import assert from 'assert/strict';

const schemaPath = process.argv[2];
const db = new EmbeddedPostgres({ databaseDir: '/tmp/pgdata', user: 'postgres', password: 'pw', port: 54329, persistent: false });
fs.rmSync('/tmp/pgdata', { recursive: true, force: true });
await db.initialise();
await db.start();
const client = new pg.Client({ host: 'localhost', port: 54329, user: 'postgres', password: 'pw', database: 'postgres' });
await client.connect();

const stub = `
create role anon nologin; create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
create publication supabase_realtime;
`;
await client.query(stub);
const schema = fs.readFileSync(schemaPath, 'utf8');
await client.query(schema);
await client.query(schema); // idempotency check
console.log('✓ schema applied twice (idempotent)');

const pubs = await client.query(`select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`);
assert.deepEqual(pubs.rows.map(r => r.tablename), ['family_members', 'live_locations', 'profiles', 'sos_alerts']);
console.log('✓ realtime publication has 4 tables');

const mk = async (email, name) => (await client.query(
  `insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id`, [email, { display_name: name }])).rows[0].id;
const A = await mk('a@x.com', 'Asha'), B = await mk('b@x.com', 'Bala'), C = await mk('c@x.com', '');

async function as(uid, sql, params = []) {
  await client.query('begin');
  try {
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    const r = await client.query(sql, params);
    await client.query('commit');
    return r.rows;
  } catch (e) { await client.query('rollback'); throw e; }
}
const fails = async (p, re) => { await assert.rejects(p, re); };

let r = await client.query('select display_name from profiles order by display_name');
assert.deepEqual(r.rows.map(x => x.display_name), ['Asha', 'Bala', 'c']);
console.log('✓ profiles auto-created on signup (name falls back to email prefix)');

const fam = (await as(A, `select * from create_family('Sharma Family')`))[0];
assert.match(fam.invite_code, /^[A-HJ-NP-Z2-9]{6}$/);
console.log('✓ create_family →', fam.invite_code);
await fails(as(C, `select * from join_family('ZZZZZZ')`), /Invalid invite code/);
await as(B, `select * from join_family($1)`, [fam.invite_code.toLowerCase()]);
await as(B, `select * from join_family($1)`, [fam.invite_code]); // re-join is a no-op
r = await as(A, `select user_id, role from family_members where family_id=$1 order by role`, [fam.id]);
assert.equal(r.length, 2);
console.log('✓ join_family (case-insensitive, idempotent)');

await fails(as(C, `insert into family_members(family_id,user_id) values ($1,$2)`, [fam.id, C]), /row-level security/);
console.log('✓ outsiders cannot insert themselves into a family');

const rep = (uid, lat, lng, t) => as(uid,
  `select report_location($1,$2,5,0,0,0.8,false,$3)`, [lat, lng, t]);
const t0 = new Date('2026-12-10T06:00:00Z');
const at = s => new Date(t0.getTime() + s * 1000).toISOString();
await rep(A, 12.9716, 77.5946, at(0));
await rep(A, 12.97161, 77.59461, at(20));   // tiny move, 20 s → not stored in history
await rep(A, 12.9800, 77.5946, at(40));     // ~930 m move → stored
await rep(A, 12.98001, 77.5946, at(120));   // > 60 s later → stored
await rep(A, 12.0, 77.0, at(30));           // out-of-order older fix must not overwrite live
r = await as(B, `select lat, lng, battery from live_locations where user_id=$1`, [A]);
assert.equal(r.length, 1); assert.equal(r[0].lat, 12.98001);
console.log('✓ family member sees live location; stale fixes ignored');
r = await as(C, `select * from live_locations where user_id=$1`, [A]);
assert.equal(r.length, 0);
r = await as(C, `select * from profiles where id=$1`, [A]);
assert.equal(r.length, 0);
r = await as(C, `select * from location_history where user_id=$1`, [A]);
assert.equal(r.length, 0);
console.log('✓ non-member sees nothing (live, profile, history)');
r = await as(B, `select count(*)::int n from location_history where user_id=$1`, [A]);
assert.equal(r[0].n, 4); // 0, 40, 120 and the out-of-order 30 (history keeps it)
console.log('✓ history thinning works (', r[0].n, 'points )');

r = await as(C, `update live_locations set lat=0 where user_id=$1 returning *`, [A]);
assert.equal(r.length, 0);
await fails(as(C, `insert into location_history(user_id,lat,lng,recorded_at) values ($1,1,1,now())`, [A]), /row-level security/);
console.log('✓ cannot write someone else\'s location');

await as(A, `select set_sharing(false)`);
r = await as(B, `select lat, sharing_enabled from live_locations where user_id=$1`, [A]);
assert.equal(r[0].lat, null); assert.equal(r[0].sharing_enabled, false);
await rep(A, 13.0, 77.6, at(300));
r = await as(B, `select lat, battery from live_locations where user_id=$1`, [A]);
assert.equal(r[0].lat, null); assert.equal(r[0].battery, 0.8);
r = await as(B, `select count(*)::int n from location_history where user_id=$1`, [A]);
assert.equal(r[0].n, 4);
await as(A, `select set_sharing(true)`);
console.log('✓ pausing clears coordinates and stops history');

const sos = (await as(B, `select * from raise_sos($1, 12.9, 77.5, 10, 'Help')`, [fam.id]))[0];
r = await as(A, `select id from sos_alerts where family_id=$1 and resolved_at is null`, [fam.id]);
assert.equal(r.length, 1);
await fails(as(C, `select * from raise_sos($1, 1, 1, 1, '')`, [fam.id]), /Not a member/);
r = await as(C, `select * from sos_alerts`);
assert.equal(r.length, 0);
await as(A, `select resolve_sos($1)`, [sos.id]);
await fails(as(A, `select resolve_sos($1)`, [sos.id]), /already resolved/);
console.log('✓ SOS raise / visibility / resolve');

await fails(as(B, `select remove_member($1,$2)`, [fam.id, A]), /Only admins/);
await fails(as(B, `select regenerate_invite_code($1)`, [fam.id]), /Only admins/);
const newCode = (await as(A, `select regenerate_invite_code($1) c`, [fam.id]))[0].c;
assert.notEqual(newCode, fam.invite_code);
await fails(as(C, `select * from join_family($1)`, [fam.invite_code]), /Invalid invite code/);
console.log('✓ admin-only actions enforced; old invite code stops working');

await as(C, `select * from join_family($1)`, [newCode]);
await as(A, `select remove_member($1,$2)`, [fam.id, C]);
r = await as(C, `select * from profiles where id=$1`, [A]);
assert.equal(r.length, 0);
console.log('✓ removed member loses access');

await as(A, `select leave_family($1)`, [fam.id]);
r = await as(B, `select role from family_members where family_id=$1 and user_id=$2`, [fam.id, B]);
assert.equal(r[0].role, 'admin');
console.log('✓ admin leaving promotes next member');

await as(B, `select leave_family($1)`, [fam.id]);
r = await client.query(`select count(*)::int n from families where id=$1`, [fam.id]);
assert.equal(r.rows[0].n, 0);
console.log('✓ last member leaving deletes the family');

const f2 = (await as(A, `select * from create_family('Two')`))[0];
await as(B, `select * from join_family($1)`, [f2.invite_code]);
await as(B, `select delete_my_account()`);
r = await client.query(`select (select count(*) from auth.users where id=$1)::int u, (select count(*) from location_history where user_id=$1)::int h, (select count(*) from profiles where id=$1)::int p`, [B]);
assert.deepEqual(r.rows[0], { u: 0, h: 0, p: 0 });
console.log('✓ delete_my_account removes the user and their data');

await fails(as('', `select * from create_family('x')`), /Not signed in|permission denied/);
await client.query('begin'); await client.query('set local role anon');
await assert.rejects(client.query(`select heartbeat()`), /permission denied/);
await client.query('rollback');
console.log('✓ anonymous callers are rejected');

await client.end();
await db.stop();
console.log('\nALL DATABASE TESTS PASSED');
