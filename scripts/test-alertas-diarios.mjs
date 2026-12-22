import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarCentralNotificacoes as gerar, separarNotificacoes } from "../lib/notificacoes.ts";

const agora = new Date("2026-12-22T17:00:00Z");
const g = { id: "a", codigo: "24", descricao: "Câmara", local: "Açougue", estado: "ligada" };
const faixa = { ...g, limiteMin: -22, limiteMax: -14 };
const r = (temperatura, dia = 22, hora = "10", origem = "medicao") => ({
  id: dia + "-" + hora, geladeiraId: "a", origem, temperatura,
  dataHora: "2026-12-" + dia + "T" + hora + ":00:00Z",
});
const central = (lista, item = g) => gerar([item], lista, agora);
const historico = [r(-18, 19), r(-17, 20), r(-18, 21)];
test("24 pendências geram um resumo no horário personalizado de Brasília", () => {
  const equipamentos = Array.from({length:24}, (_,i) => ({...g,id:String(i)}));
  assert.equal(gerar(equipamentos, [], agora, "14:01").length, 0);
  const itens = gerar(equipamentos, [], agora, "14:00");
  assert.equal(itens.length, 1);
  assert.match(itens[0].mensagem, /24 de 24/);
});
test("sete horas de silêncio e temperatura positiva habitual", () => {
  assert.deepEqual(central([r(8),r(8,21)]), []);
});
test("alta e queda simétricas, inclusive no limiar", () => {
  for (const d of [-5, 5, -10, 10]) {
    const [n] = central([r(-18+d), ...historico]);
    assert.match(n.titulo, d < 0 ? /Queda/ : /Alta/);
    assert.equal(n.tipo, Math.abs(d) === 10 ? "critica" : "aviso");
  }
});
test("um único alerta para desvio e violação da faixa, inclusive sem histórico", () => {
  for (const t of [-25, 8]) {
    assert.equal(central([r(t),...historico], faixa).length, 1);
    assert.equal(central([r(t)], faixa)[0].tipo, "critica");
  }
});
test("a normalização encerra o evento, sem alerta inverso", () => {
  assert.deepEqual(central([r(8), r(-18,22,"11"), ...historico]), []);
  assert.deepEqual(central([r(8), r(-18,22,"11")], faixa), []);
});
test("estimativas, dados futuros e inválidos não resolvem pendências", () => {
  const itens = central([r(8,22,"11","estimativa"), r(NaN), r(8,23), {...r(8),dataHora:"x"}]);
  assert.deepEqual(itens.map(n=>n.tipo), ["resumo"]);
});
test("desligada e arquivada não alertam. Reativada exige nova leitura", () => {
  for (const estado of ["desligada","arquivada"]) assert.deepEqual(central([r(8)], {...faixa,estado}), []);
  assert.equal(central([r(8)], {...faixa,estadoDesde:r(0,22,"12").dataHora})[0].tipo,"resumo");
});
test("sem histórico suficiente não compara medições distantes", () => {
  assert.deepEqual(central([r(8),r(-18,18)]), []);
});
test("exclusão preservada até nova ocorrência", () => {
  const itens = central([r(8)],faixa);
  const excluidas = [itens[0].id];
  assert.equal(separarNotificacoes(itens,[],excluidas).visiveis.length,0);
  assert.equal(separarNotificacoes(central([r(9,22,"11")],faixa),[],excluidas).visiveis.length,1);
});
