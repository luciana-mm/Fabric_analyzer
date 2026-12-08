"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  XCircle,
} from "lucide-react";
import { FAILURE_CATEGORY_LABELS } from "@/hooks/useDashboardData";
import type { GroupedBatchItem } from "./types";

interface InspectionHistoryProps {
  batches: GroupedBatchItem[];
}

const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatTimeWithSeconds = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
};

const fabricKindBadge = (kind: GroupedBatchItem["fabricKind"]) => {
  if (kind === "patterned") return "Detalhado · Anomalib";
  if (kind === "mixed") return "Misto · OpenCV + Anomalib";
  return "Liso · OpenCV";
};

export const InspectionHistory = ({ batches }: InspectionHistoryProps) => {
  const [expandedBatches, setExpandedBatches] = useState<Record<string, boolean>>({});

  const toggleBatch = (batchCode: string) => {
    setExpandedBatches((prev) => ({
      ...prev,
      [batchCode]: !prev[batchCode],
    }));
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
          <History className="h-3.5 w-3.5 text-stone-400" />
          Histórico por lote
        </h3>
        <span className="font-mono text-xs text-stone-500">
          {batches.length} {batches.length === 1 ? "lote" : "lotes"}
        </span>
      </div>

      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
        {batches.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-stone-500">
            Nenhum lote registrado para os filtros aplicados.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {batches.map((batch) => {
              const isExpanded = Boolean(expandedBatches[batch.batchCode]);
              const batchApproved = batch.rejectedReadings === 0;

              return (
                <div key={batch.batchCode} className="report-batch-group">
                  <button
                    type="button"
                    onClick={() => toggleBatch(batch.batchCode)}
                    aria-expanded={isExpanded}
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left text-xs transition-colors hover:bg-stone-50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        data-no-print
                        className="text-stone-400"
                        aria-hidden="true"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </span>

                      {batchApproved ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-stone-900">
                            {batch.batchCode}
                          </span>
                          <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                            {fabricKindBadge(batch.fabricKind)}
                          </span>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-stone-500">
                          <span>
                            <strong className="font-mono font-semibold text-stone-800">
                              {batch.totalReadings}
                            </strong>{" "}
                            {batch.totalReadings === 1 ? "leitura" : "leituras"} (
                            <span className="font-mono text-emerald-700">
                              {batch.approvedReadings} ok
                            </span>
                            {batch.rejectedReadings > 0 && (
                              <>
                                {" · "}
                                <span className="font-mono text-rose-700">
                                  {batch.rejectedReadings} repr.
                                </span>
                              </>
                            )}
                            )
                          </span>

                          {batch.avgDeltaE !== null && (
                            <span>
                              ΔE médio{" "}
                              <strong className="font-mono font-medium text-stone-800">
                                {batch.avgDeltaE.toFixed(2).replace(".", ",")}
                              </strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          batch.totalDefects > 0
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {batch.totalDefects}{" "}
                        {batch.totalDefects === 1 ? "defeito" : "defeitos"}
                      </span>

                      <span className="font-mono text-[11px] text-stone-400">
                        {formatDateTime(batch.lastAnalyzedAt)}
                      </span>
                    </div>
                  </button>

                  {/* Leituras individuais dentro do lote */}
                  {isExpanded && (
                    <div className="border-t border-stone-100 bg-stone-50/60 px-4 py-2.5">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[560px] text-left text-xs">
                          <thead>
                            <tr className="border-b border-stone-200 text-[11px] font-medium text-stone-500">
                              <th className="py-1.5 pr-3 font-medium">Horário</th>
                              <th className="py-1.5 pr-3 font-medium">Tipo</th>
                              <th className="py-1.5 pr-3 font-medium">ΔE / Cor</th>
                              <th className="py-1.5 pr-3 font-medium">Precisão</th>
                              <th className="py-1.5 pr-3 font-medium">Defeitos</th>
                              <th className="py-1.5 pr-3 font-medium">Causa</th>
                              <th className="py-1.5 text-right font-medium">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-200/60">
                            {batch.readings.map((reading) => {
                              const causeSummary =
                                reading.failureCategories.length > 0
                                  ? reading.failureCategories
                                      .map((cat) => FAILURE_CATEGORY_LABELS[cat])
                                      .join(" · ")
                                  : "—";

                              return (
                                <tr key={reading.id} className="text-[11px]">
                                  <td className="py-2 pr-3 font-mono text-stone-600">
                                    {formatTimeWithSeconds(reading.analyzedAt)}
                                  </td>
                                  <td className="py-2 pr-3 text-stone-700">
                                    {reading.isPatterned ? "Detalhado" : "Liso"}
                                  </td>
                                  <td className="py-2 pr-3 font-mono text-stone-800">
                                    {reading.isPatterned ||
                                    reading.deltaEMeasured === null ? (
                                      <span className="text-stone-400">—</span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5">
                                        {reading.measuredColorHex && (
                                          <span
                                            className="inline-block h-3 w-3 shrink-0 rounded-sm border border-stone-300"
                                            style={{
                                              backgroundColor:
                                                reading.measuredColorHex,
                                            }}
                                            title={`Cor medida: ${reading.measuredColorHex}`}
                                          />
                                        )}
                                        {reading.deltaEMeasured
                                          .toFixed(2)
                                          .replace(".", ",")}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 pr-3 font-mono text-stone-700">
                                    {reading.precisionPercent !== null
                                      ? `${reading.precisionPercent
                                          .toFixed(1)
                                          .replace(".", ",")}%`
                                      : "—"}
                                  </td>
                                  <td className="py-2 pr-3 font-mono">
                                    <span
                                      className={
                                        reading.defectCount > 0
                                          ? "font-semibold text-rose-700"
                                          : "text-stone-600"
                                      }
                                    >
                                      {reading.defectCount}
                                    </span>
                                  </td>
                                  <td className="max-w-[200px] truncate py-2 pr-3 text-stone-600" title={reading.failureReason ?? causeSummary}>
                                    {causeSummary}
                                  </td>
                                  <td className="py-2 text-right">
                                    {reading.result === "ok" ? (
                                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        Aprovada
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                                        <XCircle className="h-3.5 w-3.5" />
                                        Reprovada
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
