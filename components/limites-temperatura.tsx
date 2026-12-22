"use client";

import { useState, type FormEvent } from "react";
import type { Geladeira } from "@/lib/types";
import { parseTemperatura } from "@/lib/temperatura-form";

export function LimitesTemperatura({ equipamentos, atualizar }: {
  equipamentos: Geladeira[];
  atualizar?: () => void;
}) {
  const [id, selecionar] = useState("");
  const [status, informar] = useState("");
  const [salvando, salvar] = useState(false);
  const g = equipamentos.find(item => item.id === id);
  const semFaixa = equipamentos.filter(item => item.limiteMin == null || item.limiteMax == null).length;
  async function enviar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!g || salvando) return;
    const dados = new FormData(event.currentTarget);
    const min = String(dados.get("min")).trim();
    const max = String(dados.get("max")).trim();
    const limiteMin = parseTemperatura(min);
    const limiteMax = parseTemperatura(max);
    if ((min || max) && (limiteMin === null || limiteMax === null || limiteMin >= limiteMax)) {
      informar("Informe os dois valores, com o mínimo menor que o máximo.");
      return;
    }
    salvar(true);
    informar("");
    try {
      const resposta = await fetch("/api/geladeiras/" + encodeURIComponent(id), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limiteMin, limiteMax }),
      });
      if (!resposta.ok) throw new Error();
      atualizar?.();
      informar("Limites salvos para " + g.codigo + ".");
    } catch { informar("Não foi possível salvar. Confira sua conexão e tente de novo."); }
    finally { salvar(false); }
  }
  const campo = "w-full min-w-0 rounded-lg border bg-background p-2 text-base";
  return <details className="rounded-lg border p-3 text-sm">
    <summary className="cursor-pointer font-medium">Limites por equipamento · {semFaixa} sem faixa</summary>
    <p className="my-2 text-muted-foreground">Sem limites, só avaliamos variações. Defina a faixa de cada equipamento conforme os produtos armazenados.</p>
    <select className={campo} aria-label="Equipamento" value={id} disabled={salvando}
      onChange={e => { selecionar(e.target.value); informar(""); }}>
      <option value="">Escolha o equipamento</option>
      {equipamentos.map(item => <option key={item.id} value={item.id}>{item.codigo} — {item.descricao}
        {item.limiteMin == null ? " · sem faixa" : " · " + item.limiteMin + " a " + item.limiteMax + " °C"}</option>)}
    </select>
    {g && <form key={g.id} onSubmit={enviar} className="mt-3 space-y-2">
      <fieldset disabled={salvando} className="grid grid-cols-2 gap-2">
        <label>Mínimo (°C)<input name="min" className={campo} defaultValue={g.limiteMin ?? ""} /></label>
        <label>Máximo (°C)<input name="max" className={campo} defaultValue={g.limiteMax ?? ""} /></label>
      </fieldset>
      <p className="text-xs text-muted-foreground">Para remover a faixa, deixe os dois campos vazios e salve.</p>
      <button disabled={salvando} className="w-full rounded-lg bg-primary text-primary-foreground p-3">{salvando ? "Salvando…" : "Salvar limites"}</button>
    </form>}
    <p role="status">{status}</p>
  </details>;
}
