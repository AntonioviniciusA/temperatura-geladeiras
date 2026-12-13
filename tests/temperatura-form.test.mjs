import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTemperatura, ajustarTemperatura } from "../lib/temperatura-form.ts";
test("aceita extremos abaixo de -30 e acima de +30, e decimais", () => {
  assert.equal(parseTemperatura("-40,5"), -40.5);
  assert.equal(parseTemperatura("+35.5"), 35.5);
  assert.equal(parseTemperatura("0"), 0);
  assert.equal(parseTemperatura("-18."), -18);
});
test("rejeita texto e números incompletos ou não finitos", () => {
  for (const valor of ["", "-", "abc", "1a", "Infinity", "1e3", "1,2,3"]) assert.equal(parseTemperatura(valor), null);
});
test("ajusta meio grau sem impedir extremos", () => {
  assert.equal(ajustarTemperatura("-30", -0.5), "-30,5");
  assert.equal(ajustarTemperatura("30", 0.5), "30,5");
});
