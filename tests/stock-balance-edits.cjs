const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");

async function main(){
  const db=new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls; create table admins(id uuid primary key,active boolean); create table availability_products(id uuid primary key,name text,active boolean,sizes jsonb,stock_details jsonb,revision int default 1,updated_at timestamptz default now());grant select on admins to service_role;grant select,update on availability_products to service_role;");
    const migration=async suffix=>{
      const dir=path.join(__dirname,"../supabase/migrations");
      const file=fs.readdirSync(dir).find(n=>n.endsWith(suffix+".sql"));
      await db.exec(fs.readFileSync(path.join(dir,file),"utf8"));
    };
    await migration("qr_unit_inventory");
    const scarf=randomUUID(),shirt=randomUUID(),actor=randomUUID();
    await db.query("insert into admins values($1,true)",[actor]);
    await db.query("insert into availability_products(id,name,active,sizes,stock_details) values($1,'Шарф',true,'[]',$3),($2,'Рубашка',true,'[\"M\"]',$4)",
      [scarf,shirt,{colors:[]},{colors:[{name:"Белый",sizes:["M"]}]}]);
    const move=async(kind,data,id=randomUUID())=>(await db.query("select move_stock_units($1,$2,$3,'Тест',$4) r",[id,kind,actor,data])).rows[0].r;
    const line=(product,color,size,quantity,codes=[])=>({product,color,size,quantity,codes});
    await move("receive",{lines:[line(scarf,"чёрный","ONE",2),line(scarf,"черный","1",2)]});
    await migration("stock_balance_edits");
    const perms=(await db.query("select has_function_privilege('anon','set_stock_quantity(uuid,uuid,text,uuid,text,text,integer,integer,text)','execute') as anon,has_table_privilege('authenticated','stock_counts','update') as authed")).rows[0];
    assert.deepEqual(perms,{anon:false,authed:false});
    await db.exec("set role service_role");
    const set=async(product,color,size,expected,qty,id=randomUUID(),user=actor)=>(await db.query("select set_stock_quantity($1,$2,'test',$3,$4,$5,$6,$7) r",[id,user,product,color,size,expected,qty])).rows[0].r;
    const stock=async(product,color,size)=>Number((await db.query("select available from stock_unit_totals where product_id=$1 and stock_color_key(color)=stock_color_key($2) and size=$3",[product,color,size])).rows[0].available);
    const code=n=>"00-"+String(n).padStart(12,"0");
    assert.equal(await stock(scarf,"Чёрный","1"),4);
    await assert.rejects(set(scarf,"чёрный","1",4,1,randomUUID(),randomUUID()),/администратор/);
    const request=randomUUID();
    assert.equal((await set(scarf,"чёрный","1",4,1,request)).labels,0);
    await set(scarf,"чёрный","1",4,1,request);
    await assert.rejects(set(scarf,"чёрный","1",4,8),/Остаток изменился/);
    const pickId=randomUUID();await move("pick",{code:code(2)},pickId);await move("pick",{code:code(2)},pickId);
    assert.equal(await stock(scarf,"чёрный","1"),0);
    await assert.rejects(move("pick",{code:code(3)}),/нулю/);
    await move("return_list",{lines:[line(scarf,"черный","1",1,[code(2)])]});
    assert.equal(await stock(scarf,"чёрный","1"),1);
    assert.equal((await set(scarf,"черный","1",1,3)).labels,0);
    assert.equal((await set(scarf,"чёрный","1",3,6)).labels,2);
    assert.equal(await stock(scarf,"чёрный","1"),6);
    await set(scarf,"Синий","1",null,0);assert.equal(await stock(scarf,"Синий","1"),0);
    assert.equal((await set(scarf,"Синий","1",0,2001)).labels,2001);
    await set(shirt,"бордовый","2XL",null,2);
    await move("receive",{lines:[line(shirt,"бордовый","2XL",2)]});
    assert.equal(await stock(shirt,"бордовый","2XL"),4);
    assert.equal(await stock(scarf,"черный","1"),6);
    const rename=(from,to,n)=>db.query("select set_stock_quantity($1,$2,'test',$3,$4,'1',$5,$5,$6)",[randomUUID(),actor,scarf,to,n,from]);
    await assert.rejects(rename("чёрный","Синий",6),/уже есть/);
    await rename("чёрный","Графит",6);
    await move("pick",{code:code(2)});
    assert.equal(await stock(scarf,"Графит","1"),5);
    await move("return_list",{lines:[line(scarf,"Графит","1",1,[code(2)])]});
    assert.equal(await stock(scarf,"Графит","1"),6);
    console.log("PASS legacy scarf codes, manual corrections, uncounted to zero, shortage without invalidating labels, idempotency, stale update, QR pick/return, new clothing variant and role grants.");
  } finally {await db.close();}
}
main().catch(e=>{console.error(e.message,e.detail || "");process.exitCode=1;});
