export const HORARIO_PADRAO = "09:00";
export const FUSO_NOTIFICACOES = "America/Sao_Paulo";

const formatador = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO_NOTIFICACOES,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function horarioValido(hora: string | null): hora is string {
  return !!hora && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hora);
}

export function horarioInicial(atual: string | null, legado: string | null): string {
  if (horarioValido(atual)) return atual;
  // Migra o horário padrão antigo (08h); preserva personalizações diferentes.
  if (horarioValido(legado) && legado !== "08:00") return legado;
  return HORARIO_PADRAO;
}

export function estadoAgenda(agora: Date, horario: string, ultimoDia: string | null) {
  const partes = Object.fromEntries(formatador.formatToParts(agora).map(p => [p.type, p.value]));
  const dia = `${partes.year}-${partes.month}-${partes.day}`;
  const hora = `${partes.hour}:${partes.minute}`;
  return { dia, enviar: horarioValido(horario) && hora >= horario && ultimoDia !== dia };
}

export type EstadoTeste = "pendente" | "enviado" | "confirmado";
export function estadoTeste(valor: string | null): EstadoTeste {
  return valor === "enviado" || valor === "confirmado" ? valor : "pendente";
}
