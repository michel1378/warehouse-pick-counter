const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");

async function main() {
  const db=new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table admins(id uuid primary key,active boolean); create table availability_products(id uuid primary key,name text,active boolean,sizes jsonb,stock_details jsonb,revision int default 1,updated_at timestamptz default now());grant select on admins to service_role;grant select,update on availability_products to service_role;");
    const dir=path.join(__dirname,"../supabase/migrations");
    async function migrate(name) {
      const file=fs.readdirSync(dir).find(f=>f.endsWith("_"+name+".sql"));
      await db.exec(fs.readFileSync(path.join(dir,file),"utf8"));
    }
    for(const name of ["qr_unit_inventory","stock_balance_edits","stock_batches_and_recounts"]) await migrate(name);
    const actor=randomUUID(),shirt=randomUUID(),hat=randomUUID(),group=randomUUID();
    await db.query("insert into admins values ($1,true)",[actor]);
    await db.query("insert into availability_products(id,name,active,sizes,stock_details,stock_by_color) values($1,'Рубашка',true,'[\"M\",\"L\"]','{}',false),($2,'Шапка',true,'[]','{}',true)",[shirt,hat]);
    const line=(product,color,size,quantity,codes=[])=>({product,color,size,quantity,codes});
    const code=n=>"00-"+String(n).padStart(12,"0");
    const at=(kind,data,id=randomUUID())=>db.query("select move_stock_units($1,$2,$3,'Тест',$4)",[id,kind,actor,data]);
    await at("receive",{lines:[line(shirt,"Чёрный","M",4),line(shirt,"серый","L",1),line(hat,"серый","1",2)]});
    const old=randomUUID();
    await at("pick",{code:code(1)},old);
    await migrate("stock_sales_statistics");
    await db.exec("set role service_role");
    const id=randomUUID(),single=randomUUID();
    const grouped={code:code(2),orderId:group};
    await at("pick",grouped,id);
    await at("pick",grouped,id);
    await assert.rejects(at("pick",grouped),/уже собрали/);
    const second=randomUUID();
    await at("pick",{code:code(5),orderId:group},second);
    await at("pick",{code:code(6),orderId:single},single);
    const ret=randomUUID(),listed=randomUUID();
    await at("return",{code:code(2)},ret);
    await assert.rejects(at("return",{code:code(2)}),/уже на полке/);
    const list={lines:[line(hat,"серый","1",3,[code(6)])]};
    await at("return_list",list,listed);
    await at("return_list",list,listed);
    await db.query("select set_stock_quantity($1,$2,'test',$3,'графит','1',4,4,'серый')",[randomUUID(),actor,hat]);
    assert.equal(Number((await db.query("select available from stock_unit_totals where product_id=$1",[hat])).rows[0].available),4);
    await db.exec("reset role");
    // Simulate picks bracketing Moscow midnight, with the second grouped item on the next day.
    await db.query("update stock_sales_lines set happened_at='2026-09-10 21:00Z'");
    await db.query("update stock_sales_lines set happened_at='2026-09-10 20:59Z' where operation_id in ($1,$2)",[old,id]);
    await db.exec("set role service_role");
    async function report(from,to) {
      return (await db.query("select stock_sales_report($1,$2,'Europe/Moscow') as r",[from,to])).rows[0].r;
    }
    const all=await report("2026-09-09 21:00Z","2026-09-11 21:00Z");
    assert.deepEqual(all.days,[
      {day:"2026-09-11",orders:1,picked:2,returned:4,unlinked:0},
      {day:"2026-09-10",orders:1,picked:2,returned:0,unlinked:1}
    ]);
    const daily=await report("2026-09-10 21:00Z","2026-09-11 21:00Z");
    assert.deepEqual(daily.days,[all.days[0]]);
    assert.equal(all.variants.length,3);
    const accessory=all.variants.find(v=>v.product_id===hat);
    assert.deepEqual([accessory.size,accessory.color,accessory.picked,accessory.returned],["","серый",1,3]);
    const black=all.variants.find(v=>v.product_id===shirt && v.size==="M");
    assert.deepEqual([black.picked,black.returned],[2,1]);
    const empty=await report("2026-08-01Z","2026-08-02Z");
    assert.deepEqual([empty.days,empty.variants],[[],[]]);
    assert.equal(empty.catalog.length,2);
    const perms=(await db.query("select has_function_privilege('anon','stock_sales_report(timestamptz,timestamptz,text)','execute') as use,has_table_privilege('authenticated','stock_sales_lines','select') as read")).rows[0];
    assert.deepEqual(perms,{use:false,read:false});
    console.log("PASS stock statistics: accepted picks, grouped orders across midnight, retries, old scans, return lists, colour history and access.");
  } finally {await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
