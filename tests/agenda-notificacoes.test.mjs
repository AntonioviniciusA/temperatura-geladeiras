import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { estadoAgenda, horarioInicial, horarioValido, estadoTeste } from "../lib/agenda-notificacoes.ts";

test("padrão às 9h e migração do antigo horário padrão", () => {
  assert.equal(horarioInicial(null, null), "09:00");
  assert.equal(horarioInicial(null, "08:00"), "09:00");
  assert.equal(horarioInicial(null, "10:30"), "10:30");
  assert.equal(horarioInicial("08:00", null), "08:00");
  assert.equal(horarioValido("25:00"), false);
});
test("só vence às 9h de Brasília, independentemente da zona do navegador", () => {
  assert.equal(estadoAgenda(new Date("2026-12-13T11:59:59Z"), "09:00", null).enviar, false);
  assert.deepEqual(estadoAgenda(new Date("2026-12-13T12:00:00Z"), "09:00", null), { dia: "2026-12-13", enviar: true });
});
test("não repete no mesmo dia e reconhece a virada em Brasília", () => {
  assert.equal(estadoAgenda(new Date("2026-12-14T01:00:00Z"), "09:00", "2026-12-13").enviar, false);
  assert.equal(estadoAgenda(new Date("2026-12-14T12:00:00Z"), "09:00", "2026-12-13").enviar, true);
});
test("teste pendente, apresentado e confirmado são estados distintos", () => {
  assert.equal(estadoTeste(null), "pendente");
  assert.equal(estadoTeste("enviado"), "enviado");
  assert.equal(estadoTeste("confirmado"), "confirmado");
  assert.equal(estadoTeste("inválido"), "pendente");
});

function worker(paineis) {
  const eventos = {};
  const abertos = [];
  const self = { addEventListener: (nome, cb) => eventos[nome] = cb, clients: {
    matchAll: async () => paineis, openWindow: async url => abertos.push(url),
  }};
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), { self, URL });
  async function clicar(kind) {
    let promessa;
    let fechou = false;
    eventos.notificationclick({ notification: { data: { kind }, close: () => fechou = true }, waitUntil: p => promessa = p });
    await promessa;
    assert.equal(fechou, true);
  }
  return { clicar, abertos };
}
test("ao clicar no teste, abre o painel de confirmação se não houver aba", async () => {
  const w = worker([]);
  await w.clicar("test");
  assert.deepEqual(w.abertos, ["/#configuracao-notificacoes"]);
});
test("ao clicar no teste, foca painel aberto e sinaliza confirmação", async () => {
  let focado = false;
  let mensagem;
  const w = worker([{ url: "https://example.com/", focus: async () => focado = true, postMessage: msg => mensagem = msg.type }]);
  await w.clicar("test");
  assert.equal(focado, true);
  assert.equal(mensagem, "bpv-notification-test");
  assert.deepEqual(w.abertos, []);
});
