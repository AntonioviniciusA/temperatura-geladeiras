import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularEstimativas, diaBrasilia, dataValida, limitesDia, indexarRegistros, mediaVizinha } from "../lib/estimativas.ts";
import { gerarCentralNotificacoes, separarNotificacoes, apagarNotificacoesLidas, gerarNotificacoes } from "../lib/notificacoes.ts";
const g = {id:"g",codigo:"01",descricao:"Freezer",local:"Frente",criadoEm:"2026-12-01T15:00:00Z",ordem:0,estado:"ligada"};
const r = (id,dia,temp,origem="medicao") => ({id,geladeiraId:"g",dataHora:dia+"T15:00:00Z",temperatura:temp,origem});
const now = new Date("2026-12-13T15:00:00Z");
const pedido = dia => ({geladeiraId:"g",dia});
test("calcula a média no servidor a partir de medições reais e não propaga estimativas", () => {
  const registros = [r("a","2026-12-10",-20),r("b","2026-12-12",-10),r("c","2026-12-12",100,"estimativa")];
  assert.equal(mediaVizinha(indexarRegistros(registros),"g","2026-12-11"),-15);
  assert.deepEqual(calcularEstimativas([pedido("2026-12-11")],[g],registros,now),[{...pedido("2026-12-11"),temperatura:-15}]);
  assert.deepEqual(calcularEstimativas([pedido("2026-12-11")],[g],[r("c","2026-12-12",-10,"estimativa")],now),[]);
});
test("não preenche dia já registrado, duplicado, futuro, anterior ao cadastro ou equipamento desligado", () => {
  const regs = [r("a","2026-12-10",-20),r("b","2026-12-12",-10)];
  const p = [pedido("2026-12-11"),pedido("2026-12-11"),pedido("2026-12-10"),pedido("2026-12-13"),pedido("2026-11-30")];
  assert.equal(calcularEstimativas(p,[g],regs,now).length,1);
  assert.equal(calcularEstimativas(p,[{...g,estado:"desligada"}],regs,now).length,0);
});
test("datas são validadas e agrupadas no fuso de Brasília", () => {
  assert.equal(diaBrasilia("2026-12-12T01:30:00Z"),"2026-12-11");
  assert.deepEqual(limitesDia("2026-12-11"),["2026-12-11T03:00:00.000Z","2026-12-12T03:00:00.000Z"]);
  assert.equal(dataValida("2026-02-30"),false);
});
test("alertas anteriores são incorporados à central com IDs estáveis para leitura e exclusão", () => {
  const regs = [r("a","2026-12-10",-20),r("b","2026-12-12",5)];
  const a = gerarCentralNotificacoes([g],regs,now);
  const atraso = a.find(n => n.titulo.startsWith("Medição atrasada"));
  assert.ok(atraso);
  assert.ok(a.some(n => n.titulo.startsWith("Temperatura Elevada")));
  const b = gerarCentralNotificacoes([g],regs,new Date(now.getTime()+30000));
  const apagadas = apagarNotificacoesLidas([atraso.id],[atraso.id],[]);
  assert.ok(!separarNotificacoes(b,[atraso.id],apagadas).visiveis.some(n => n.id===atraso.id));
});
test("estimativa não gera alerta de variação nem simula medição real", () => {
  const regs = [r("a","2026-12-12",-20),r("b","2026-12-13",25,"estimativa")];
  const a = gerarNotificacoes([g],regs,now);
  assert.ok(!a.some(n=>n.tipo==="critica"));
  assert.match(a.find(n=>n.tipo==="resumo").mensagem,/0 de 1 equipamentos medidos/);
});

test("lacunas longas usam os dias reais mais próximos e respeitam primeiro registro", () => {
  const registros=[r("a","2026-12-02",-20),r("b","2026-12-10",-10),r("s","2026-12-06",100,"estimativa")];
  const pedidos=[pedido("2026-12-01"),pedido("2026-12-05"),pedido("2026-12-11")];
  assert.deepEqual(calcularEstimativas(pedidos,[g],registros,now),[{...pedido("2026-12-05"),temperatura:-15},{...pedido("2026-12-11"),temperatura:-10}]);
});
