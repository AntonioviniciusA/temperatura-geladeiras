import { test } from "node:test";
import assert from "node:assert/strict";
import { hashSenha, conferirSenha, senhaValida, hashToken } from "../lib/seguranca-senhas.ts";
import { diasValidos, corteRetencao } from "../lib/retencao.ts";
test("hash com salt único, validação de senha antiga e rejeição de senha incorreta",async()=>{
  const h=await hashSenha("senha-ficticia-123");
  const outro=await hashSenha("senha-ficticia-123");
  assert.notEqual(h,outro);assert.ok(!h.includes("senha-ficticia-123"));
  assert.equal(await conferirSenha("senha-ficticia-123",h),true);
  assert.equal(await conferirSenha("errada",h),false);
  assert.equal(await conferirSenha("senha-ficticia-123",null),false);
  assert.equal(await conferirSenha("senha-ficticia-123","invalido"),false);
  assert.equal(senhaValida("123"),false);
  assert.equal(senhaValida("senha-ficticia-123"),true);
  assert.equal(hashToken("sessao-test"),hashToken("sessao-test"));
});
test("retenção ilimitada e períodos de dias válidos",()=>{
  const agora=new Date("2026-12-14T12:00:00Z");
  assert.equal(corteRetencao(null,agora),null);
  assert.equal(corteRetencao(30,agora),"2026-11-14T12:00:00.000Z");
  for(const v of [0,-1,1.2,"30",40000,undefined])assert.equal(diasValidos(v),false);
  for(const v of [1,30,365,36500,null])assert.equal(diasValidos(v),true);
});
