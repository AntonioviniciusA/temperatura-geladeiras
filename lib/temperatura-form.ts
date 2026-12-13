// Aceita decimal com ponto ou vírgula, sem aceitar texto parcial, NaN ou infinito.
export function parseTemperatura(valor: string): number | null {
  const texto = valor.trim().replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(texto)) return null;
  const temperatura = Number(texto);
  return Number.isFinite(temperatura) ? temperatura : null;
}
export function ajustarTemperatura(valor: string, delta: number): string {
  const atual = parseTemperatura(valor) ?? 0;
  return (Math.round((atual + delta) * 10) / 10).toFixed(1).replace(".", ",");
}
