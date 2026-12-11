const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID: uuid } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");

async function install(db) {
  const root = path.join(__dirname, "../supabase");
  const migrations = fs.readdirSync(path.join(root, "migrations"));
  const migrate = async name => {
    const file = migrations.find(filename => filename.endsWith("_" + name + ".sql"));
    assert.ok(file, "Missing " + name);
    await db.exec(fs.readFileSync(path.join(root, "migrations", file), "utf8"));
  };
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(fs.readFileSync(path.join(root, "schema.sql"), "utf8").replace("create extension if not exists pgcrypto;", ""));
  for (const name of [
    "scanner_input_metadata", "scanner_agent", "work_shifts", "order_assembly_intervals",
    "scanner_client_time", "too_fast_antifraud", "employee_attendance", "ai_reviews",
    "employee_time_session_edits", "order_search", "global_barcode_uniqueness", "scanner_reliability"
  ]) await migrate(name);

  await db.exec(`
    create table availability_products(id uuid primary key, name text, active boolean, sizes jsonb,
      stock_details jsonb, revision int default 1, updated_at timestamptz default now());
    grant select,update on employees,work_shifts,availability_products to service_role;
    grant select,insert on scanner_event_receipts to service_role;
    grant select on scans,admins,scanner_agent_events,work_shift_pauses to service_role;
  `);
  for (const name of ["qr_unit_inventory", "stock_balance_edits", "stock_batches_and_recounts", "stock_sales_statistics"]) {
    await migrate(name);
  }
  await migrate("scanner_stock_events");
}

async function run(db) {
  const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
  const access = await one(`
    select has_function_privilege('anon','scanner_stock_scan(jsonb,boolean)','execute') as anon,
      has_function_privilege('authenticated','scanner_stock_scan(jsonb,boolean)','execute') as authed,
      has_function_privilege('service_role','scanner_stock_scan(jsonb,boolean)','execute') as backend
  `);
  assert.deepEqual(access, {anon:false, authed:false, backend:true});
  const employee = uuid(), other = uuid(), shirt = uuid(), hat = uuid();
  await db.query("insert into employees(id,name,pin_hash) values($1,'Алёна','test'),($2,'Пётр','test')", [employee,other]);
  await db.query(`insert into availability_products(id,name,active,sizes,stock_details,stock_by_color)
    values ($1,'Альпака',true,'["M","XL"]','{}',false),($2,'Шапка',true,'[]','{}',true)`, [shirt,hat]);
  await db.exec("set role service_role; begin read only");
  const probe = (await one("select scanner_stock_scan('{}',true) r")).r;
  assert.equal(probe.ready,true);
  assert.equal(probe.stockVersion,1);
  await db.exec("commit");

  const action = async (who, kind, id = null) =>
    (await one("select scanner_shift_action($1,$2,$3,$4) r", [who,kind,uuid(),id])).r;
  const shift = (await action(employee, "start")).id;
  const otherShift = (await action(other, "start")).id;
  const line = (product, color, size, quantity) => ({product,color,size,quantity,codes:[]});
  await db.query("select move_stock_units($1,'receive',$2,'Алёна',$3)", [uuid(),employee,{lines:[
    line(shirt,"серый","M",2),line(shirt,"бежевый","XL",1),line(hat,"чёрный","1",1)
  ]}]);

  const code = id => "00-" + String(id).padStart(12, "0");
  const request = (number, mode, extra = {}) => ({
    event_id:uuid(), employee_id:employee, shift_id:shift, scanner_device:"fixture", duration_ms:90,
    barcode:code(number), scanned_at:new Date().toISOString(), stock_mode:mode, ...extra
  });
  const stock = async (body, expected = "counted") => {
    const reply = (await one("select scanner_stock_scan($1,false) r",[body])).r;
    assert.equal(reply.eventId,body.event_id);
    assert.equal(reply.acknowledged,true);
    assert.equal(reply.stockMode,body.stock_mode);
    assert.equal(reply.result,expected,JSON.stringify(reply));
    assert.equal(reply.success,expected === "counted");
    assert.ok(reply.reason && reply.message);
    return reply;
  };
  const shelf = async () => (await db.query("select on_shelf from stock_units order by id")).rows.map(r=>r.on_shelf);
  const parcel = request(1,"pick",{barcode:"P00119280697"});
  delete parcel.stock_mode;
  const paid = (await one("select scanner_scan_v2($1,false) r",[parcel])).r;
  assert.equal(paid.result,"counted");
  assert.equal(paid.earningsToday,23);

  assert.equal((await stock(request(1,"pick",{event_id:parcel.event_id}),"rejected")).reason,"event_mismatch");
  await stock(request(1,"toggle"),"rejected");
  await stock(request(1,"return",{stock_order_id:uuid()}),"rejected");
  await stock(request(1,"pick",{scanned_at:new Date(Date.now()+3600000).toISOString()}),"rejected");
  await stock(request(0,"pick"),"rejected");
  await stock(request(0,"return",{barcode:"KK-000000000000"}),"rejected");
  await stock(request(999,"return"),"rejected");
  await stock(request(1,"pick",{shift_id:otherShift}),"rejected");
  await stock(request(1,"pick",{employee_id:other}),"rejected");
  await stock(request(1,"pick",{duration_ms:1999}),"rejected");
  await action(employee,"pause",shift);
  const paused = request(1,"pick");
  const pauseReceipt = await stock(paused,"rejected");
  await action(employee,"resume",shift);
  assert.deepEqual(await stock(paused,"rejected"),pauseReceipt);
  await db.query("update employees set permissions='{}' where id=$1",[employee]);
  await stock(request(1,"pick"),"rejected");
  await db.query("update employees set permissions='{picking}',active=false where id=$1",[employee]);
  await stock(request(1,"pick"),"rejected");
  await db.query("update employees set active=true where id=$1",[employee]);
  assert.deepEqual(await shelf(),[true,true,true,true]);

  const first = request(1,"pick");
  const picked = await stock(first);
  assert.equal(picked.reason,"stock_picked");
  assert.ok(!("stockIdentity" in picked));
  assert.equal((await stock({...first,stock_mode:"return"},"rejected")).reason,"event_mismatch");
  assert.equal((await stock({...first,barcode:code(2)},"rejected")).reason,"event_mismatch");
  assert.deepEqual(await shelf(),[false,true,true,true]);
  const duplicate = request(1,"pick");
  const rejected = await stock(duplicate,"rejected");
  assert.deepEqual(await shelf(),[false,true,true,true]);
  const back = request(1,"return");
  const returned = await stock(back);
  assert.equal(returned.reason,"stock_returned");
  const stale = request(1,"pick",{scanned_at:new Date(Date.parse(first.scanned_at)-1).toISOString()});
  assert.equal((await stock(stale,"rejected")).reason,"late_scan");
  await stock(request(1,"return"),"rejected");
  // Delayed network retries must preserve the original outcome across subsequent shelf changes.
  assert.deepEqual(await stock(first),picked);
  assert.deepEqual(await stock(duplicate,"rejected"),rejected);
  assert.deepEqual(await shelf(),[true,true,true,true]);
  const group = {stock_order_id:uuid()};
  await stock(request(1,"pick",group));
  await stock(request(3,"pick",group));
  await stock(request(4,"pick",group));
  assert.deepEqual(await stock(back),returned);
  assert.deepEqual(await shelf(),[false,true,false,false]);
  const salesTime = await one("select happened_at from stock_sales_lines where operation_id=$1",[first.event_id]);
  assert.equal(salesTime.happened_at.toISOString(),first.scanned_at);

  const report = (await one("select stock_sales_report('-infinity','infinity','Europe/Moscow') r")).r;
  const sum = key => report.days.reduce((total,row)=>total + row[key],0);
  assert.deepEqual(["orders","picked","returned","unlinked"].map(sum),[2,4,1,0]);
  assert.deepEqual(report.variants.map(row=>[row.size,row.picked,row.returned]).sort(), [
    ["",1,0],["M",2,1],["XL",1,0]
  ]);
  assert.equal((await one("select count(*)::int n from scans")).n,1);
  const done = await action(employee,"finish",shift);
  assert.equal(done.orders_count,1);
  assert.equal(Number(done.earnings),23);
  await stock(request(2,"pick"),"rejected");
  assert.deepEqual(await shelf(),[false,true,false,false]);
  console.log("PASS agent stock: grants, active picker, shifts, QR modes, durable retries, grouped sales, separate carrier earnings.");
}

async function main() {
  const db = new PGlite();
  try {
    await install(db);
    await run(db);
  } finally {
    await db.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
