import { test } from "node:test";
import assert from "node:assert/strict";
import { gerarNotificacoes } from "../lib/notificacoes.ts";

const equipamento = { id: "g", codigo: "09", descricao: "Soul", local: "Frente", criadoEm: "2026-01-01T00:00:00Z", ordem: 1 };
const registro = (id, temperatura, dataHora, geladeiraId = "g") => ({ id, temperatura, dataHora, geladeiraId });
const antes = registro("a", -18, "2026-12-12T13:00:00Z");
const as8 = registro("b", -13, "2026-12-13T11:00:00Z");
const agora = (iso) => new Date(iso);

test("variação de 5 graus é crítica mesmo antes das 9h", () => {
  const resultado = gerarNotificacoes([equipamento], [as8, antes], agora("2026-12-13T11:59:00Z"));
  assert.equal(resultado.length, 1);
  assert.equal(resultado[0].tipo, "critica");
  assert.match(resultado[0].mensagem, /\+5 °C/);
});
test("variação negativa de 5 graus também é crítica", () => {
  const resultado = gerarNotificacoes([equipamento], [antes, { ...as8, temperatura: -23 }], agora("2026-12-13T11:59:00Z"));
  assert.match(resultado[0].mensagem, /-5 °C/);
});
test("resumo fica disponível às 9h de Brasília inclusive com painel aberto mais tarde", () => {
  for (const horario of ["2026-12-13T12:00:00Z", "2026-12-13T18:00:00Z"]) {
    const resultado = gerarNotificacoes([equipamento, { ...equipamento, id: "g2" }], [antes, as8, registro("c", 2, "2026-12-13T13:00:00Z", "g2")], agora(horario));
    const resumo = resultado.find(n => n.tipo === "resumo");
    assert.equal(resumo.id, "resumo:2026-12-13");
    assert.match(resumo.mensagem, /1 de 2 equipamentos medidos.*1 pendentes; 1 com variação grave/);
  }
});
test("não alerta sem referência ou com variação inferior a 5", () => {
  assert.equal(gerarNotificacoes([equipamento], [as8], agora("2026-12-13T11:59:00Z")).length, 0);
  assert.equal(gerarNotificacoes([equipamento], [antes, { ...as8, temperatura: -13.1 }], agora("2026-12-13T11:59:00Z")).length, 0);
});
test("ignora registro futuro, inválido e de equipamento removido", () => {
  const resultado = gerarNotificacoes([equipamento], [antes, registro("c", 35, "2026-12-14T11:00:00Z"), registro("d", NaN, "2026-12-13T11:00:00Z"), registro("e", 30, "2026-12-13T11:00:00Z", "removido")], agora("2026-12-13T11:59:00Z"));
  assert.equal(resultado.length, 0);
});
test("preserva ocorrência crítica do dia mesmo com nova medição estável e IDs determinísticos", () => {
  const registros = [antes, as8, registro("c", -12, "2026-12-13T11:30:00Z")];
  const a = gerarNotificacoes([equipamento], registros, agora("2026-12-13T11:59:00Z"));
  const b = gerarNotificacoes([equipamento], registros, agora("2026-12-13T11:59:30Z"));
  assert.equal(a.length, 1);
  assert.equal(a[0].id, b[0].id);
});

test("desligadas não ficam pendentes e arquivadas não geram alertas", () => {
  const desligada = { ...equipamento, estado: "desligada", estadoDesde: "2026-12-13T11:00:00Z" };
  const arquivada = { ...equipamento, id: "g2", estado: "arquivada" };
  const resultado = gerarNotificacoes([desligada, arquivada], [], agora("2026-12-13T12:00:00Z"));
  assert.equal(resultado.length, 2);
  assert.match(resultado[0].titulo, /Equipamento desligado/);
  assert.match(resultado[1].mensagem, /0 de 0 equipamentos medidos.*0 pendentes.*1 desligado/);
});
