// Run after npm run build. Uses a disposable local SQLite database, never production.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
const dir=await mkdtemp(join(tmpdir(),"bpv-config-"));
const url="file:"+join(dir,"test.db");
const port=3187, base="http://127.0.0.1:"+port;
const server=spawn(process.execPath,["node_modules/next/dist/bin/next","start","--hostname","127.0.0.1","--port",String(port)],{
  env:{...process.env,TURSO_CONNECTION_URL:url,TURSO_DATABASE_URL:url,TURSO_AUTH_TOKEN:"test",ADMIN_PASSWORD:"acesso-teste-original",MASTER_PASSWORD:""},stdio:"ignore"
});
const db=createClient({url});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function req(path,body,cookie){
  return fetch(base+path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json",...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function status(path,body,cookie,esperado){
  const r=await req(path,body,cookie);
  const j=await r.json();
  assert.equal(r.status,esperado,JSON.stringify(j));return {r,j};
}
const login=async senha=>(await status("/api/auth/login",{password:senha},null,200)).r.headers.get("set-cookie").split(";")[0];
try {
  let ready=false;
  for(let i=0;i<30;i++){try{const r=await req("/api/auth/check");if(r.ok){ready=true;break;}}catch{}await pause(500);}
  assert.ok(ready,"Servidor de teste iniciou");
  await status("/api/configuracoes",undefined,"auth_session=authenticated",401);
  await status("/api/registros",undefined,null,401);
  const a=await login("acesso-teste-original"),b=await login("acesso-teste-original");
  // Duas sessões representam dispositivos independentes.
  const notificacoes=(body,cookie=a,code=200)=>status("/api/notificacoes",body,cookie,code);
  await notificacoes(undefined,null,401);
  await notificacoes({lidas:[],apagadas:["alerta:a"]},null,401);
  assert.deepEqual((await notificacoes(undefined)).j,{lidas:[],apagadas:[]});
  await notificacoes({lidas:["alerta:a","alerta:b"],apagadas:[]});
  assert.ok((await notificacoes(undefined,b)).j.lidas.includes("alerta:a"));
  await notificacoes({lidas:[],apagadas:["alerta:a"]},b);
  // Uma aba antiga envia novamente o estado lido; não pode ressuscitar a notificação.
  await notificacoes({lidas:["alerta:a"],apagadas:[]});
  const persistido=(await notificacoes(undefined)).j;
  assert.deepEqual(persistido,{lidas:["alerta:b"],apagadas:["alerta:a"]});
  await notificacoes({lidas:[],apagadas:["alerta:a"]});
  await notificacoes({lidas:[null],apagadas:[]},a,400);
  await notificacoes({lidas:[],apagadas:Array(501).fill("x")},a,400);
  assert.deepEqual((await notificacoes(undefined,b)).j,persistido);
  const config=async(body,cookie=a,code=200)=>status("/api/configuracoes",body,cookie,code);
  const initial=(await config(undefined)).j;
  assert.deepEqual([initial.mestreConfigurada,initial.historicoDias,initial.logsDias],[false,null,30]);
  await config({acao:"cadastrarMestre",senhaAnterior:"errada",novaSenha:"mestre-teste-123"},a,403);
  await config({acao:"cadastrarMestre",senhaAnterior:"acesso-teste-original",novaSenha:"mestre-teste-123"});
  await config({acao:"cadastrarMestre",senhaAnterior:"acesso-teste-original",novaSenha:"mestre-teste-456"},a,409);
  await config({acao:"alterarMestre",senhaAnterior:"acesso-teste-original",novaSenha:"mestre-teste-456"},a,403);
  await config({acao:"alterarMestre",senhaAnterior:"mestre-teste-123",novaSenha:"mestre-teste-456"});
  await status("/api/registros/estimativas",{senha:"mestre-teste-123",pedidos:[{geladeiraId:"g",dia:"2026-12-12"}]},a,403);
  await status("/api/registros/estimativas",{senha:"mestre-teste-456",pedidos:[{geladeiraId:"g",dia:"2026-12-12"}]},a,200);
  await config({acao:"alterarAcesso",senhaAnterior:"errada",novaSenha:"acesso-teste-novo"},a,403);
  await config({acao:"alterarAcesso",senhaAnterior:"acesso-teste-original",novaSenha:"acesso-teste-novo"});
  assert.equal((await status("/api/auth/check",undefined,b,200)).j.authenticated,false);
  await status("/api/auth/login",{password:"acesso-teste-original"},null,401);
  const c=await login("acesso-teste-novo");
  assert.equal((await config(undefined,c)).j.mestreConfigurada,true);
  const old=new Date(Date.now()-40*86400000).toISOString(),recent=new Date().toISOString();
  await db.batch([
    {sql:"INSERT INTO geladeiras (id,codigo,descricao,local,criadoEm) VALUES ('g','01','Teste','Teste',?)",args:[old]},
    {sql:"INSERT INTO registros_temperatura (id,geladeiraId,temperatura,dataHora) VALUES ('antigo','g',-20,?),('recente','g',-20,?)",args:[old,recent]},
    {sql:"INSERT INTO logs (id,acao,detalhes,dataHora) VALUES ('antigo','Teste','Antigo',?),('recente','Teste','Recente',?)",args:[old,recent]},
  ],"write");
  await config({acao:"retencao",senhaAnterior:"mestre-teste-456",historicoDias:30,logsDias:30,confirmar:false},c,400);
  assert.equal((await db.execute("SELECT id FROM registros_temperatura")).rows.length,2);
  await config({acao:"retencao",senhaAnterior:"mestre-teste-456",historicoDias:30,logsDias:null,confirmar:true},c);
  await status("/api/registros",undefined,c,200);
  assert.deepEqual((await db.execute("SELECT id FROM registros_temperatura")).rows.map(r=>r.id),["recente"]);
  assert.equal((await db.execute("SELECT id FROM logs WHERE id='antigo'")).rows.length,1);
  await config({acao:"retencao",senhaAnterior:"mestre-teste-456",historicoDias:null,logsDias:30,confirmar:true},c);
  await status("/api/logs",undefined,c,200);
  assert.equal((await db.execute("SELECT id FROM logs WHERE id='antigo'")).rows.length,0);
  assert.equal((await db.execute("SELECT id FROM logs WHERE id='recente'")).rows.length,1);
  const before="2026-07-31T15:00:00.000Z", august="2026-08-02T15:00:00.000Z";
  await db.execute({sql:"INSERT INTO geladeiras (id,codigo,descricao,local,criadoEm) VALUES ('h','02','Teste 2','Teste',?)",args:[before]});
  await db.batch([
    {sql:"INSERT INTO registros_temperatura (id,geladeiraId,temperatura,dataHora) VALUES ('h-jul','h',-20,?),('h-aug','h',-10,?)",args:[before,august]},
  ],"write");
  await status("/api/registros/estimativas",{senha:"mestre-teste-456",pedidos:[{geladeiraId:"h",dia:"2026-08-01"},{geladeiraId:"h",dia:"2026-08-05"}]},c,200).then(x=>assert.equal(x.j.preenchidos,2));
  await status("/api/registros/estimativas",{senha:"mestre-teste-456",pedidos:[{geladeiraId:"h",dia:"2026-08-01"}]},c,200).then(x=>assert.equal(x.j.preenchidos,0));
  await config({acao:"historicoAgosto",senhaAnterior:"mestre-teste-456",confirmar:false},c,400);
  await config({acao:"historicoAgosto",senhaAnterior:"mestre-teste-456",confirmar:true},c);
  assert.equal((await db.execute("SELECT id FROM registros_temperatura WHERE id='h-jul'")).rows.length,0);
  assert.equal((await db.execute("SELECT id FROM registros_temperatura WHERE id='h-aug'")).rows.length,1);
  assert.equal((await db.execute("SELECT primeiraMedicaoEm FROM geladeiras WHERE id='h'")).rows[0].primeiraMedicaoEm,before);
  assert.equal((await config(undefined,c)).j.historicoInicio,"2026-08-01T03:00:00.000Z");
  const raw=(await db.execute("SELECT senhaAcessoHash,senhaMestreHash FROM configuracoes_sistema")).rows[0];
  assert.ok(raw.senhaAcessoHash.startsWith("scrypt:")&&raw.senhaMestreHash.startsWith("scrypt:"));
  assert.ok(!JSON.stringify((await config(undefined,c)).j).includes("Hash"));
  console.log("API: cadastro único, troca de senhas, revogação, estimativas, retenções independentes e proteção de credenciais OK.");
}finally{db.close();server.kill();if(server.exitCode===null) await new Promise(r=>server.once("exit",r));await rm(dir,{recursive:true,force:true});}
