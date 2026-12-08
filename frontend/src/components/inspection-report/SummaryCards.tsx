"use client";

import { AlertTriangle, Clock, Layers, Palette } from "lucide-react";
import { formatSecondsLabel } from "./types";

interface SummaryCardsProps {
  totalReadings: number;
  totalBatches: number;
  plainReadings: number;
  patternedReadings: number;
  totalDefects: number;
  plainDefects: number;
  patternedDefects: number;
  avgDefectsPerReading: number;
  avgDeltaE: number | null;
  maxDeltaE: number | null;
  deltaEReadingCount: number;
  deltaEThreshold: number | null;
  avgProcessingTimeMs: number;
}

export const SummaryCards = ({
  totalReadings,
  totalBatches,
  plainReadings,
  patternedReadings,
  totalDefects,
  plainDefects,
  patternedDefects,
  avgDefectsPerReading,
  avgDeltaE,
  maxDeltaE,
  deltaEReadingCount,
  deltaEThreshold,
  avgProcessingTimeMs,
}: SummaryCardsProps) => {
  const deltaEExceeded =
    deltaEThreshold !== null && avgDeltaE !== null && avgDeltaE > deltaEThreshold;

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
        Indicadores da inspeção
      </h3>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Leituras e Lotes */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-stone-500">
            <span>Total de leituras</span>
            <Layers className="h-3.5 w-3.5 text-stone-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
            {totalReadings.toLocaleString("pt-BR")}
          </p>
          <p className="mt-1.5 text-xs text-stone-500">
            <span className="font-mono font-medium text-stone-700">
              {totalBatches}
            </span>{" "}
            {totalBatches === 1 ? "lote" : "lotes"} ·{" "}
            <span className="font-mono">{plainReadings}</span>{" "}
            {plainReadings === 1 ? "liso" : "lisos"} ·{" "}
            <span className="font-mono">{patternedReadings}</span>{" "}
            {patternedReadings === 1 ? "detalhado" : "detalhados"}
          </p>
        </div>

        {/* Defeitos e Média por leitura */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-stone-500">
            <span>Defeitos detectados</span>
            <AlertTriangle className="h-3.5 w-3.5 text-stone-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <p
              className={`font-mono text-2xl font-bold ${
                totalDefects > 0 ? "text-rose-700" : "text-emerald-700"
              }`}
            >
              {totalDefects.toLocaleString("pt-BR")}
            </p>
            <span className="text-xs text-stone-500">
              média{" "}
              <strong className="font-mono font-semibold text-stone-800">
                {avgDefectsPerReading.toFixed(2).replace(".", ",")}
              </strong>
              /leitura
            </span>
          </div>
          <p className="mt-1.5 text-xs text-stone-500">
            <span className="font-mono">{plainDefects}</span> em liso ·{" "}
            <span className="font-mono">{patternedDefects}</span> em detalhado
          </p>
        </div>

        {/* Colorimetria ΔE médio e máximo */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-stone-500">
            <span>ΔE médio / máximo</span>
            <Palette className="h-3.5 w-3.5 text-stone-400" />
          </div>
          {avgDeltaE !== null && maxDeltaE !== null ? (
            <>
              <div className="mt-2 flex items-baseline gap-2">
                <p
                  className={`font-mono text-2xl font-bold ${
                    deltaEExceeded ? "text-rose-700" : "text-stone-900"
                  }`}
                >
                  {avgDeltaE.toFixed(2).replace(".", ",")}
                </p>
                <span className="text-xs text-stone-500">
                  máx.{" "}
                  <strong
                    className={`font-mono font-semibold ${
                      deltaEThreshold !== null && maxDeltaE > deltaEThreshold
                        ? "text-rose-700"
                        : "text-stone-800"
                    }`}
                  >
                    {maxDeltaE.toFixed(2).replace(".", ",")}
                  </strong>
                </span>
              </div>
              <p className="mt-1.5 text-xs text-stone-500">
                Em <span className="font-mono">{deltaEReadingCount}</span>{" "}
                {deltaEReadingCount === 1 ? "leitura" : "leituras"} de tecido liso
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 font-mono text-2xl font-bold text-stone-400">
                —
              </p>
              <p className="mt-1.5 text-xs text-stone-500">
                Sem medições colorimétricas no filtro
              </p>
            </>
          )}
        </div>

        {/* Tempo médio */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-stone-500">
            <span>Tempo médio</span>
            <Clock className="h-3.5 w-3.5 text-stone-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-stone-900">
            {formatSecondsLabel(avgProcessingTimeMs)}
          </p>
          <p className="mt-1.5 text-xs text-stone-500">
            por leitura registrada
          </p>
        </div>
      </div>
    </section>
  );
};
