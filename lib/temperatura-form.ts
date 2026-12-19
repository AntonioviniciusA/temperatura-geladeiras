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

// Limites de conferência de digitação, não uma classificação sanitária.
const TOLERANCIA_HISTORICA = 5;
const LIMITE_CONFERENCIA = 30;
export const MAX_MEDICOES_REFERENCIA = 10;

export interface AvisoTemperatura {
  informada: number;
  habitual: number | null;
  diferenca: number | null;
  correcaoNegativa: number | null;
  motivo: "historico" | "faixa";
}

export interface ConfirmacaoTemperatura {
  confirmada?: boolean;
  temperaturaOriginal?: number;
}

// Recebe medições reais do equipamento, ordenadas da mais recente à mais antiga.
export function conferirTemperatura(informada: number, recentes: readonly number[]): AvisoTemperatura | null {
  const valores = recentes.filter(Number.isFinite).slice(0, MAX_MEDICOES_REFERENCIA).sort((a, b) => a - b);
  const meio = Math.floor(valores.length / 2);
  const habitual = valores.length === 0 ? null : valores.length % 2 === 1
    ? valores[meio] : valores[meio - 1] / 2 + valores[meio] / 2;
  const diferenca = habitual === null ? null : Math.abs(informada - habitual);
  const foraFaixa = Math.abs(informada) > LIMITE_CONFERENCIA;
  if (!foraFaixa && (diferenca === null || diferenca <= TOLERANCIA_HISTORICA)) return null;

  // Nunca inverter automaticamente nem sugerir negativo para equipamentos com padrão positivo.
  const negativa = informada > 0 && habitual !== null && habitual < 0
    && Math.abs(informada) <= LIMITE_CONFERENCIA
    && Math.abs(-informada - habitual) <= TOLERANCIA_HISTORICA;
  return {
    informada, habitual, diferenca, correcaoNegativa: negativa ? -informada : null,
    motivo: diferenca !== null && diferenca > TOLERANCIA_HISTORICA ? "historico" : "faixa",
  };
}

export class TemperaturaForaDoNormalError extends Error {
  readonly aviso: AvisoTemperatura;
  constructor(aviso: AvisoTemperatura) {
    super("Temperatura fora do normal");
    this.name = "TemperaturaForaDoNormalError";
    this.aviso = aviso;
  }
}

export function formatarTemperatura(valor: number): string {
  return new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 10 }).format(valor).replace("-", "−");
}
