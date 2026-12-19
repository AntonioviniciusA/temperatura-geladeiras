// Node.js 22.18+ / 24+: node --test scripts/test-temperatura-form.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  conferirTemperatura,
  formatarTemperatura,
  parseTemperatura,
  TemperaturaForaDoNormalError,
} from "../lib/temperatura-form.ts";

test("freezer habitual -18: +17 pede confirmação e sugere -17", () => {
  const aviso = conferirTemperatura(17, [-18, -19, -17, -18, -18]);
  assert.deepEqual(aviso, {
    informada: 17, habitual: -18, diferenca: 35, correcaoNegativa: -17, motivo: "historico",
  });
  assert.equal(conferirTemperatura(aviso.correcaoNegativa, [-18, -19, -17, -18, -18]), null);
  assert.ok(new TemperaturaForaDoNormalError(aviso) instanceof Error);
});

test("valores normais e limite de tolerância não interrompem a rotina", () => {
  for (const valor of [-23, -18, -17, -13]) {
    assert.equal(conferirTemperatura(valor, [-18]), null);
  }
  assert.equal(conferirTemperatura(4, [4, 5, 3]), null);
});

test("desvios reais continuam registráveis: sem sugestão de sinal enganosa", () => {
  for (const [valor, historico] of [[17, [4, 3, 5]], [8, [-18]], [-31, [-18]], [-14, [4]]]) {
    const aviso = conferirTemperatura(valor, historico);
    assert.ok(aviso);
    assert.equal(aviso.correcaoNegativa, null);
  }
});

test("usa mediana das últimas dez leituras, resistindo a um valor extremo", () => {
  const historico = [-18, -18, -17, -19, -18, -18, 19, -18, -18, -18, 100];
  assert.equal(conferirTemperatura(17, historico).habitual, -18);
  assert.equal(conferirTemperatura(17, [-19, -17]).habitual, -18);
});

test("sem histórico não inventa um padrão nem sugere inverter o sinal", () => {
  assert.equal(conferirTemperatura(17, []), null);
  const aviso = conferirTemperatura(31, []);
  assert.equal(aviso.habitual, null);
  assert.equal(aviso.correcaoNegativa, null);
  assert.equal(aviso.motivo, "faixa");
  assert.equal(conferirTemperatura(-40, [-40]).motivo, "faixa");
});

test("aceita vírgula decimal e preserva a precisão da correção", () => {
  const valor = parseTemperatura("17,5");
  assert.equal(valor, 17.5);
  assert.equal(conferirTemperatura(valor, [-18]).correcaoNegativa, -17.5);
  assert.equal(formatarTemperatura(-17.5), "−17,5");
  assert.equal(formatarTemperatura(17.5), "17,5");
});
