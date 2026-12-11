const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2020}
}).outputText, filename);
const {movement, unitCode, normalizeUnitCode, sampleUnitCode, uniqueUnitCodes}=require("../src/lib/inventory.ts");

async function main() {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create table availability_products(id uuid primary key,name text,active boolean,sizes jsonb,stock_details jsonb); grant select on availability_products to service_role;");
    const mig = fs.readdirSync(path.join(__dirname,"../supabase/migrations")).find(f=>f.endsWith("_qr_unit_inventory.sql"));
    await db.exec(fs.readFileSync(path.join(__dirname,"../supabase/migrations",mig),"utf8"));
    const product=randomUUID(), actor=randomUUID();
    await db.query("insert into availability_products values($1,'Альпака',true,'[\"M\",\"XL\"]','{\"colors\":[]}')",[product]);
    for (const role of ["anon","authenticated"]) {
      const perms=await db.query("select has_table_privilege($1,'stock_units','select') as read, has_function_privilege($1,'move_stock_units(uuid,text,uuid,text,jsonb)','execute') as write",[role]);
      assert.deepEqual(perms.rows[0],{read:false,write:false});
    }
    await db.exec("set role service_role");
    const line=(n,codes=[])=>({product,color:"Серый",size:"XL",quantity:n,codes});
    const call=async(kind,data,id=randomUUID())=>(await db.query("select move_stock_units($1,$2,$3,'Тест',$4::jsonb) as r",[id,kind,actor,JSON.stringify(data)])).rows[0].r;
    const available=async()=>Number((await db.query("select available from stock_unit_totals")).rows[0].available);
    const code=i=>"00-"+String(i).padStart(12,"0");
    assert.equal(unitCode(5),"KK-000000000005");
    assert.equal(normalizeUnitCode(unitCode(0)),sampleUnitCode);
    for (const prefix of ["KK","kk","ЛЛ","лл","КК","кк","00"]) {
      const raw=prefix+"-000000000005";
      for (const kind of ["pick","return"]) {
        assert.equal(movement.parse({id:randomUUID(),kind,data:{code:raw}}).data.code,code(5));
      }
    }
    const listRequest = codes=>movement.safeParse({id:randomUUID(),kind:"return_list",data:{lines:codes.map(c=>line(1,[c]))}});
    for(const invalid of ["123456789012","P123456789","KK-12345","KK-0000000000005","KK-00000000000a","XX-000000000005"]) {
      assert.equal(normalizeUnitCode(invalid),null);
      assert.equal(listRequest([invalid]).success,false);
    }
    assert.equal(listRequest([unitCode(0)]).success,false);
    assert.equal(uniqueUnitCodes([unitCode(1),code(1)]),false);
    assert.equal(listRequest([unitCode(1),code(1)]).success,false);
    const mixed = listRequest([unitCode(1),code(2)]).data;
    assert.deepEqual(mixed.data.lines.map(l=>l.codes),[[code(1)],[code(2)]]);
    const batch=randomUUID();
    const receipt=await call("receive",{lines:[line(150)]},batch);
    assert.equal(receipt.labels,150);assert.equal(await available(),150);
    assert.deepEqual(await call("receive",{lines:[line(150)]},batch),receipt);
    await assert.rejects(call("receive",{lines:[line(149)]},batch),/другой операции/);
    const picks=await Promise.allSettled([call("pick",{code:code(1)}),call("pick",{code:code(1)})]);
    assert.equal(picks.filter(r=>r.status==="fulfilled").length,1);assert.equal(await available(),149);
    await call("return",{code:code(1)});assert.equal(await available(),150);
    await assert.rejects(call("return",{code:code(1)}),/уже на полке/);
    for(let i=1;i<=20;i++) await call("pick",{code:code(i)});
    const known=Array.from({length:17},(_,i)=>code(i+1));
    await assert.rejects(call("return_list",{lines:[line(20,[...known,code(150)])]}),/уже на полке/);
    assert.equal(await available(),130);
    const returns=randomUUID(), manifest={lines:[line(20,known)]};
    assert.equal((await call("return_list",manifest,returns)).labels,3);
    await call("return_list",manifest,returns);assert.equal(await available(),150);
    assert.equal((await db.query("select count(*)::int as n from stock_units where batch_id=$1",[returns])).rows[0].n,3);
    const oldPick=randomUUID();
    await call("pick",{code:code(1)},oldPick);await call("return",{code:code(1)});
    await call("pick",{code:code(1)},oldPick);assert.equal(await available(),150);
    await assert.rejects(call("return_list",{lines:[line(2,[code(0)])]}),/QR/);
    await assert.rejects(call("receive",{lines:[line(1000),line(1)]}),/количество/);
    assert.equal(await available(),150);
    console.log("QR inventory: 150 units, receipt replay, duplicate pick/return, mixed 17+3 return, rollback, stale retry, role grants passed.");
  } finally {await db.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
