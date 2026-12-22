import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("não repete avisos críticos na atualização do painel ou ao reabrir", async () => {
  const codigo = readFileSync(new URL("../hooks/use-notifications.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(codigo, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const dados = new Map();
  const entregas = [];
  class Notification {
    static permission = "granted";
    constructor(titulo) { entregas.push(titulo); }
  }
  function abrir() {
    const exports = {};
    runInNewContext(js, { exports, require: () => ({}), navigator: {}, Notification,
      localStorage: { getItem: k => dados.get(k), setItem: (k,v) => dados.set(k,v) } });
    return exports.avisarCriticas;
  }
  const agora = new Date("2026-12-22T15:00:00Z");
  const n = { id: "1", titulo: "Queda", dataHora: agora.toISOString() };
  const avisar = abrir();
  await avisar([n], agora);
  await avisar([n], agora);
  await abrir()([n], agora);
  await avisar([{ ...n, id: "2", dataHora:"2026-12-22T13:00:00Z" }], agora);
  assert.deepEqual(entregas, ["Queda"]);
  await avisar([{ ...n, id: "3" }], agora);
  assert.equal(entregas.length, 2);
});
