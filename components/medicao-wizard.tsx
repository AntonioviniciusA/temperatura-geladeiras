"use client";

import { useState, useEffect } from "react";
import type { Geladeira } from "@/lib/types";
import { parseTemperatura, ajustarTemperatura } from "@/lib/temperatura-form";
import {
  Thermometer,
  MapPin,
  ChevronRight,
  Check,
  X,
  Loader2, Power, Minus, Plus, AlertTriangle,
} from "lucide-react";

interface MedicaoWizardProps {
  geladeiras: Geladeira[];
  onRegistrar: (geladeiraId: string, temperatura: number) => Promise<void>;
  onDesligar: (geladeiraId: string) => Promise<void>;
  onFechar: () => void;
}

export function MedicaoWizard({
  geladeiras,
  onRegistrar,
  onDesligar,
  onFechar,
}: MedicaoWizardProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [temperatura, setTemperatura] = useState("");
  const [registrados, setRegistrados] = useState<string[]>([]);
  const [registrando, setRegistrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [desligada, setDesligada] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !registrando) onFechar();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onFechar, registrando]);

  useEffect(() => {
    setError(null);
  }, [currentIndex]);

  if (geladeiras.length === 0) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
        <div className="bg-card rounded-2xl p-6 max-w-md w-full text-center shadow-xl">
          <div className="w-16 h-16 bg-destructive/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <X className="w-8 h-8 text-destructive" />
          </div>
          <h2 className="text-xl font-bold text-card-foreground mb-2">
            Nenhuma geladeira
          </h2>
          <p className="text-muted-foreground mb-6">
            Não há geladeiras disponíveis para medição.
          </p>
          <button
            onClick={onFechar}
            className="px-6 py-2.5 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity"
          >
            Fechar
          </button>
        </div>
      </div>
    );
  }

  const geladeiraAtual = geladeiras[currentIndex];
  const todasRegistradas = registrados.length === geladeiras.length;

  const handleRegistrar = async () => {
    const temp = parseTemperatura(temperatura);
    if (!desligada && temp === null) return;

    setRegistrando(true);
    setError(null);
    try {
      if (desligada) await onDesligar(geladeiraAtual.id);
      else await onRegistrar(geladeiraAtual.id, temp!);
      // Sucesso: atualiza registrados e avança
      setRegistrados((prev) => [...prev, geladeiraAtual.id]);
      setTemperatura("");
      setDesligada(false);
      if (currentIndex + 1 < geladeiras.length) {
        setCurrentIndex(currentIndex + 1);
      }
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Erro ao registrar temperatura";
      setError(errorMessage);
      // Não avança, permanece na mesma geladeira
    } finally {
      setRegistrando(false);
    }
  };

  if (todasRegistradas) {
    return (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
        <div className="bg-card rounded-2xl p-8 max-w-md w-full text-center shadow-xl">
          <div className="w-16 h-16 bg-accent/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Check className="w-8 h-8 text-accent" />
          </div>
          <h2 className="text-xl font-bold text-card-foreground mb-2">
            Medição Concluída!
          </h2>
          <p className="text-muted-foreground mb-6">
            Todas as {geladeiras.length} geladeira
            {geladeiras.length !== 1 && "s"} foram registradas com sucesso.
          </p>
          <button
            onClick={onFechar}
            className="px-6 py-2.5 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90 transition-opacity"
          >
            Fechar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center sm:p-4 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-title"
    >
      <div className="bg-card rounded-t-2xl sm:rounded-2xl max-w-lg w-full shadow-xl max-h-[100dvh] overflow-y-auto overscroll-contain">
        {/* Header */}
        <div className="bg-primary px-5 py-3 flex items-center justify-between sticky top-0 z-10">
          <div>
            <p className="text-primary-foreground/80 text-sm">
              Geladeira {currentIndex + 1} de {geladeiras.length}
            </p>
            <h2
              id="wizard-title"
              className="text-primary-foreground font-semibold"
            >
              Registrar Temperatura
            </h2>
          </div>
          <button
            onClick={onFechar}
            className="p-2 text-primary-foreground/80 hover:text-primary-foreground hover:bg-primary-foreground/10 rounded-lg transition-colors"
            aria-label="Fechar wizard"
            disabled={registrando}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progresso */}
        <div className="px-6 pt-4">
          <div
            className="flex gap-1"
            role="progressbar"
            aria-valuenow={currentIndex + 1}
            aria-valuemin={1}
            aria-valuemax={geladeiras.length}
          >
            {geladeiras.map((_, i) => (
              <div
                key={i}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  i < currentIndex
                    ? "bg-accent"
                    : i === currentIndex
                      ? "bg-primary"
                      : "bg-border"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Conteúdo */}
        <div className="p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-4">
          <div className="bg-secondary rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-medium text-muted-foreground bg-background px-2 py-0.5 rounded">
                {geladeiraAtual.codigo}
              </span>
            </div>
            <h3 className="font-semibold text-foreground text-lg">
              {geladeiraAtual.descricao}
            </h3>
            <div className="flex items-center gap-1.5 mt-2 text-sm text-muted-foreground">
              <MapPin className="w-3.5 h-3.5" />
              <span>{geladeiraAtual.local}</span>
            </div>
          </div>

          {/* Exibição de erro */}
          {error && (
            <div className="mb-4 p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive text-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2" aria-label="Estado do equipamento">
            <button type="button" aria-pressed={!desligada} disabled={registrando} onClick={() => setDesligada(false)}
              className={`min-h-12 border rounded-xl flex items-center justify-center gap-2 font-semibold text-sm ${!desligada ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
              <Thermometer className="w-5 h-5" /> Ligada
            </button>
            <button type="button" aria-pressed={desligada} disabled={registrando} onClick={() => { setDesligada(true); setTemperatura(""); }}
              className={`min-h-12 border rounded-xl flex items-center justify-center gap-2 font-semibold text-sm ${desligada ? "border-warning bg-warning/15 text-foreground" : "border-border text-muted-foreground"}`}>
              <Power className="w-5 h-5" /> Desligada
            </button>
          </div>
          {desligada ? <div className="p-4 rounded-xl border border-warning/50 bg-warning/10 text-sm">
            <p className="font-semibold">Equipamento desligado</p>
            <p className="text-muted-foreground mt-1">Sem registro de temperatura. Sairá da rotina de medição até ser religado.</p>
          </div> : <>
            <div>
              <label htmlFor="temperatura" className="block text-sm font-semibold text-foreground mb-2">Temperatura atual</label>
              <div className="relative">
                <Thermometer className="absolute left-3 top-1/2 -translate-y-1/2 w-6 h-6 text-muted-foreground" />
                <input id="temperatura" type="text" inputMode="decimal" autoComplete="off" value={temperatura}
                  onChange={(e) => setTemperatura(e.target.value)} placeholder="-18,0" disabled={registrando}
                  className="w-full pl-11 pr-12 h-16 bg-input border border-border rounded-xl text-foreground text-2xl font-semibold focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
                  aria-describedby="temp-hint" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground font-medium">°C</span>
              </div>
              <p id="temp-hint" className="text-xs text-muted-foreground mt-2">Use ponto ou vírgula. Valores fora de −30 °C a +30 °C também são aceitos.</p>
              {parseTemperatura(temperatura) !== null && Math.abs(parseTemperatura(temperatura)!) > 30 &&
                <p className="mt-2 flex items-start gap-2 text-sm text-warning-foreground bg-warning/20 p-2 rounded-lg"><AlertTriangle className="w-4 h-4 shrink-0" /> Valor fora da faixa habitual. Confira a leitura antes de registrar.</p>}
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-2">Sugestões rápidas</p>
              <div className="grid grid-cols-5 gap-2">
                {[-20, -18, -15, -10, 4].map(v => <button type="button" key={v} onClick={() => setTemperatura(String(v))}
                  disabled={registrando} className="min-h-12 px-1 bg-secondary hover:bg-secondary/70 border border-border rounded-xl text-base font-semibold">{v}°</button>)}
              </div>
            </div>
            <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
              <button type="button" onClick={() => setTemperatura(prev => ajustarTemperatura(prev, -0.5))} disabled={registrando}
                className="min-h-14 bg-secondary border border-border rounded-xl flex items-center justify-center gap-2 text-lg font-bold"><Minus className="w-5 h-5" /> 0,5</button>
              <button type="button" onClick={() => setTemperatura(prev => ajustarTemperatura(prev, 0.5))} disabled={registrando}
                className="min-h-14 bg-secondary border border-border rounded-xl flex items-center justify-center gap-2 text-lg font-bold"><Plus className="w-5 h-5" /> 0,5</button>
              <button type="button" aria-label="Inverter sinal" onClick={() => setTemperatura(prev => prev.startsWith("-") ? prev.slice(1) : "-" + prev)} disabled={registrando}
                className="min-h-14 min-w-12 px-2 bg-secondary border border-border rounded-xl text-lg font-bold">+/−</button>
            </div>
          </>}

          <button
            onClick={handleRegistrar}
            disabled={(!desligada && parseTemperatura(temperatura) === null) || registrando}
            className="w-full flex items-center justify-center gap-2 px-4 min-h-14 py-3 bg-primary text-primary-foreground rounded-xl font-medium hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {registrando ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                Registrando...
              </>
            ) : (
              <>
                {desligada ? <><Power className="w-5 h-5" /> Registrar desligada</> : currentIndex + 1 === geladeiras.length ? (
                  <>
                    <Check className="w-5 h-5" />
                    Finalizar Medição
                  </>
                ) : (
                  <>
                    Próxima Geladeira
                    <ChevronRight className="w-5 h-5" />
                  </>
                )}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
