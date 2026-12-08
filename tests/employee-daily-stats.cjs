const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');

const migrationPath = path.join(__dirname, '../supabase/migrations/20261208005718_employee_daily_stats.sql');
const signature = 'public.employee_daily_stats(uuid,timestamptz,timestamptz,text)';
const employeeA = '00000000-0000-4000-8000-000000000001';
const employeeB = '00000000-0000-4000-8000-000000000002';
const employeeBulk = '00000000-0000-4000-8000-000000000003';
const employeeLong = '00000000-0000-4000-8000-000000000004';
const employeeEmpty = '00000000-0000-4000-8000-000000000005';
const from = '2026-12-04T21:00:00Z'; // 5 December, 00:00 Moscow.
const to = '2026-12-06T21:00:00Z'; // Exclusive: 7 December, 00:00 Moscow.

async function run(db) {
  // Isolated, production-compatible table columns and RLS. No remote credentials.
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table public.scans (
      id uuid primary key default gen_random_uuid(),
      barcode text unique not null,
      employee_id uuid not null,
      scanned_at timestamptz not null,
      received_at_server timestamptz
    );
    create table public.scan_attempts (
      id uuid primary key default gen_random_uuid(),
      barcode text not null,
      employee_id uuid not null,
      attempted_at timestamptz not null,
      success boolean not null,
      reason text,
      duplicate_of uuid references public.scans(id)
    );
    create index on public.scans (employee_id, scanned_at desc);
    create index on public.scan_attempts (employee_id, attempted_at desc);
    alter table public.scans enable row level security;
    alter table public.scan_attempts enable row level security;
    grant usage on schema public to service_role;
    grant select on public.scans, public.scan_attempts to service_role;
    set timezone = 'Pacific/Honolulu';
  `);
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.ok(migration.trim(), 'The real migration must exist and must not be empty');
  await db.exec(migration);

  const scan = async (employee, barcode, scannedAt, receivedAt = scannedAt) => {
    const result = await db.query(`
      insert into public.scans (employee_id, barcode, scanned_at, received_at_server)
      values ($1, $2, $3, $4) returning id
    `, [employee, barcode, scannedAt, receivedAt]);
    return result.rows[0].id;
  };
  const attempt = (employee, barcode, attemptedAt, reason, duplicateOf = null, success = false) => db.query(`
    insert into public.scan_attempts (employee_id, barcode, attempted_at, reason, duplicate_of, success)
    values ($1, $2, $3, $4, $5, $6)
  `, [employee, barcode, attemptedAt, reason, duplicateOf, success]);

  await scan(employeeA, 'before-start', '2026-12-04T20:59:59.999Z');
  const firstScan = await scan(employeeA, 'at-start', from);
  await scan(employeeA, 'moscow-next-day', '2026-12-05T21:30:00Z');
  await scan(employeeA, 'last-included-millisecond', '2026-12-06T20:59:59.999Z');
  await scan(employeeA, 'at-exclusive-end', to);
  await scan(employeeA, 'offline-in-range', '2026-12-05T10:00:00Z', '2026-12-08T10:00:00Z');
  await scan(employeeA, 'offline-before-range', '2026-11-28T14:17:21Z', '2026-12-05T10:00:00Z');
  await scan(employeeA, 'accepted-without-audit-row', '2026-12-05T12:00:00Z');
  await scan(employeeB, 'different-employee', '2026-12-05T12:00:00Z');

  await attempt(employeeA, 'at-start', from, 'duplicate', firstScan);
  await attempt(employeeA, 'at-start', '2026-12-05T11:00:00Z', 'duplicate', firstScan);
  await attempt(employeeA, 'at-start', '2026-12-05T12:00:00Z', null, firstScan);
  await attempt(employeeA, 'reason-without-link', '2026-12-05T13:00:00Z', 'duplicate');
  await attempt(employeeA, 'at-start', '2026-12-06T19:00:00Z', 'duplicate', firstScan);
  await attempt(employeeA, 'at-start', '2026-12-04T20:59:59.999Z', 'duplicate', firstScan);
  await attempt(employeeA, 'at-start', to, 'duplicate', firstScan);
  await attempt(employeeA, 'duplicates-only-day', '2026-12-08T10:00:00Z', 'duplicate', firstScan);
  await attempt(employeeB, 'at-start', '2026-12-05T12:00:00Z', 'duplicate', firstScan);
  for (const reason of ['manual', 'manual_input', 'too_fast', 'shift_inactive', 'invalid_barcode', 'employee_inactive', null]) {
    await attempt(employeeA, 'not-a-duplicate', '2026-12-05T14:00:00Z', reason);
  }
  await attempt(employeeA, 'at-start', from, 'counted', null, true);
  // A contradictory legacy row must still obey the success=false guard.
  await attempt(employeeA, 'at-start', '2026-12-05T15:00:00Z', 'duplicate', firstScan, true);

  await db.query(`
    insert into public.scans (employee_id, barcode, scanned_at, received_at_server)
    select $1, 'bulk-' || n, '2026-12-07 10:00:00+00'::timestamptz, '2026-12-08 10:00:00+00'::timestamptz
    from generate_series(1, 1505) n
  `, [employeeBulk]);
  await db.query(`
    insert into public.scan_attempts (employee_id, barcode, attempted_at, success, reason, duplicate_of)
    select $1, 'at-start', '2026-12-07 11:00:00+00'::timestamptz, false, 'duplicate', $2::uuid
    from generate_series(1, 1207)
  `, [employeeBulk, firstScan]);
  await db.query(`
    insert into public.scans (employee_id, barcode, scanned_at)
    select $1, 'long-' || n, '2020-01-01 12:00:00+00'::timestamptz + n * interval '1 day'
    from generate_series(0, 1004) n
  `, [employeeLong]);

  const privileges = (await db.query(`
    select has_function_privilege('anon', $1, 'EXECUTE') as anon,
           has_function_privilege('authenticated', $1, 'EXECUTE') as authenticated,
           has_function_privilege('service_role', $1, 'EXECUTE') as service_role,
           p.prosecdef as security_definer, p.provolatile as volatility,
           p.proretset as returns_set, p.prorettype = 'jsonb'::regtype as returns_jsonb
    from pg_proc p where p.oid = $1::regprocedure
  `, [signature])).rows[0];
  assert.deepEqual(privileges, {
    anon: false, authenticated: false, service_role: true,
    security_definer: false, volatility: 's', returns_set: false, returns_jsonb: true,
  });
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`set role ${role}`);
    try {
      await assert.rejects(
        db.query('select public.employee_daily_stats($1, $2, $3)', [employeeA, from, to]),
        error => error.code === '42501' && /function employee_daily_stats/.test(error.message),
        `${role} must not be able to call this admin reporting function`,
      );
    } finally {
      await db.exec('reset role');
    }
  }
  console.log('PASS daily stats: actual RPC is STABLE, SECURITY INVOKER, JSONB, and service-role only');

  await db.exec('set role service_role; begin read only');
  try {
    const report = async (employee, fromUtc, toUtc, timezone) => {
      const result = timezone === undefined
        ? await db.query('select public.employee_daily_stats($1, $2, $3) as data', [employee, fromUtc, toUtc])
        : await db.query('select public.employee_daily_stats($1, $2, $3, $4) as data', [employee, fromUtc, toUtc, timezone]);
      assert.equal(result.rows.length, 1, 'One SQL row must contain the complete JSON array');
      assert.ok(Array.isArray(result.rows[0].data));
      return result.rows[0].data;
    };

    assert.deepEqual(await report(employeeA, from, to), [
      { day: '2026-12-06', successful: 2, duplicates: 1 },
      { day: '2026-12-05', successful: 3, duplicates: 4 },
    ]);
    assert.deepEqual(await report(employeeA, from, to, 'Europe/Moscow'), await report(employeeA, from, to));
    assert.deepEqual(await report(employeeA, from, to, 'UTC'), [
      { day: '2026-12-06', successful: 1, duplicates: 1 },
      { day: '2026-12-05', successful: 3, duplicates: 3 },
      { day: '2026-12-04', successful: 1, duplicates: 1 },
    ]);
    console.log('PASS daily stats: Moscow midnight, inclusive last calendar day, exclusive upper timestamp, explicit timezone');
    console.log('PASS daily stats: offline client dates, successes without audit rows, legacy duplicates, other rejections excluded');

    assert.deepEqual(await report(employeeB, from, to), [
      { day: '2026-12-05', successful: 1, duplicates: 1 },
    ]);
    assert.deepEqual(await report(employeeA, '2026-12-07T21:00:00Z', '2026-12-09T21:00:00Z'), [
      { day: '2026-12-08', successful: 0, duplicates: 1 },
    ]);
    assert.deepEqual(await report(employeeA, '2026-12-06T21:00:00Z', '2026-12-09T21:00:00Z'), [
      { day: '2026-12-08', successful: 0, duplicates: 1 },
      { day: '2026-12-07', successful: 1, duplicates: 1 },
    ]);
    assert.deepEqual(await report(employeeEmpty, from, to), []);
    assert.deepEqual(await report(employeeA, '2030-01-01T00:00:00Z', '2030-02-01T00:00:00Z'), []);
    console.log('PASS daily stats: employee isolation, duplicates-only days, no invented zero days, empty array, descending order');

    assert.deepEqual(await report(employeeBulk, '2026-12-06T21:00:00Z', '2026-12-07T21:00:00Z'), [
      { day: '2026-12-07', successful: 1505, duplicates: 1207 },
    ]);
    console.log('PASS daily stats: all 1505 accepted orders and 1207 duplicate attempts aggregated, no raw-row truncation');

    const longReport = await report(employeeLong, '2019-12-31T21:00:00Z', '2024-01-01T00:00:00Z');
    assert.equal(longReport.length, 1005, 'More than 1000 aggregated days stay inside one JSON value');
    assert.equal(longReport[0].day, '2022-10-01');
    assert.equal(longReport.at(-1).day, '2020-01-01');
    for (let i = 0; i < longReport.length; i++) {
      assert.equal(longReport[i].successful, 1);
      assert.equal(longReport[i].duplicates, 0);
      if (i > 0) assert.ok(longReport[i - 1].day > longReport[i].day);
    }
    console.log('PASS daily stats: 1005 daily buckets in one JSON response; every report succeeds in a read-only transaction');
  } finally {
    await db.exec('rollback; reset role');
  }
}

(async () => {
  const db = new PGlite();
  try {
    await run(db);
  } finally {
    await db.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
