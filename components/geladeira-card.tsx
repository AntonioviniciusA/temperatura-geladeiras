"use client";
import type { Geladeira, RegistroTemperatura, EstadoGeladeira } from "@/lib/types";
import {
  Thermometer,
  MapPin,
  Loader2,
  ArrowUp,
  ArrowDown, Power, Archive,
} from "lucide-react";

interface GeladeiraCardProps {
  geladeira: Geladeira;
  ultimaTemperatura: RegistroTemperatura | null;
  mediaTemperatura?: number;
  getStatus: (
    temp: number,
    geladeiraId: string,
  ) => { color: string; label: string };
  onRemover: (id: string) => void;
  onAlterarEstado: (id: string, estado: EstadoGeladeira) => void;
  onReordenar: (id: string, direcao: "cima" | "baixo") => void;
  onVerDetalhes?: (id: string) => void;
  isRemovendo?: boolean;
  isPrimeiro: boolean;
  isUltimo: boolean;
}

export function GeladeiraCard({
  geladeira,
  ultimaTemperatura,
  mediaTemperatura,
  getStatus,
  onRemover,
  onAlterarEstado,
  onReordenar,
  onVerDetalhes,
  isRemovendo,
  isPrimeiro,
  isUltimo,
}: GeladeiraCardProps) {
  const status = ultimaTemperatura
    ? getStatus(ultimaTemperatura.temperatura, geladeira.id)
    : null;
  return (
    <div
      className={`bg-card rounded-xl border p-5 ${onVerDetalhes ? "cursor-pointer hover:border-primary/50 hover:shadow-md transition-all" : ""}`}
      onClick={() => onVerDetalhes?.(geladeira.id)}
      role={onVerDetalhes ? "button" : undefined}
      tabIndex={onVerDetalhes ? 0 : undefined}
      onKeyDown={(e) => {
        if (onVerDetalhes && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onVerDetalhes(geladeira.id);
        }
      }}
    >
      <div className="flex justify-between items-start">
        <div className="flex-1">
          <span className="text-xs bg-secondary px-2 py-0.5 rounded">
            {geladeira.codigo}
          </span>
          <h3 className="font-semibold mt-1">{geladeira.descricao}</h3>
          <div className="flex items-center gap-1 text-sm text-muted-foreground mt-2">
            <MapPin className="w-3.5 h-3.5" /> {geladeira.local}
          </div>
          {mediaTemperatura !== undefined && (
            <p className="text-xs text-muted-foreground mt-1">
              Média histórica: {mediaTemperatura.toFixed(1)}°C
            </p>
          )}
        </div>
        <div className="text-right">
          {geladeira.estado === "desligada" ? (
            <div className="text-warning-foreground rounded-lg bg-warning/20 p-2 font-semibold text-sm flex items-center gap-1"><Power className="w-4 h-4" /> Desligada</div>
          ) : ultimaTemperatura ? (
            <>
              <div className={`flex items-center gap-1 ${status?.color}`}>
                <Thermometer className="w-5 h-5" />
                <span className="text-2xl font-bold">
                  {ultimaTemperatura.temperatura}°C
                </span>
              </div>
              <span className={`text-xs ${status?.color}`}>
                {status?.label}
              </span>
              <p className="text-xs text-muted-foreground mt-1">
                {new Date(ultimaTemperatura.dataHora).toLocaleString("pt-BR")}
              </p>
            </>
          ) : (
            <div className="text-muted-foreground">--°C</div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap justify-end items-center gap-2 mt-4 pt-3 border-t">
        <button type="button" onClick={e => { e.stopPropagation(); onAlterarEstado(geladeira.id, geladeira.estado === "desligada" ? "ligada" : "desligada"); }}
          className="mr-auto flex items-center gap-1 px-2 min-h-10 rounded-lg bg-secondary text-sm font-medium">
          <Power className="w-4 h-4" /> {geladeira.estado === "desligada" ? "Religar" : "Marcar desligada"}
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onReordenar(geladeira.id, "cima");
          }}
          disabled={isPrimeiro}
          className="p-1 hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed"
          title="Mover para cima"
        >
          <ArrowUp className="w-4 h-4" />
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onReordenar(geladeira.id, "baixo");
          }}
          disabled={isUltimo}
          className="p-1 hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed"
          title="Mover para baixo"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-border mx-1" />
        <button
          onClick={(e) => {
            e.stopPropagation();
            onRemover(geladeira.id);
          }}
          disabled={isRemovendo}
          className="p-1 hover:text-destructive"
          title="Arquivar geladeira" aria-label="Arquivar geladeira"
        >
          {isRemovendo ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Archive className="w-5 h-5" />
          )}
        </button>
      </div>
    </div>
  );
}
