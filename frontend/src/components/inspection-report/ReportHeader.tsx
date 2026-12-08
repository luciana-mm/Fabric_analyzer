"use client";

import { Calendar, Download, Filter, Printer, RotateCcw, SlidersHorizontal } from "lucide-react";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type {
  InspectionReportFilters,
  ReportFabricFilter,
  ReportInspectionParams,
  ReportOperatorInfo,
  ReportPeriodFilter,
} from "./types";

interface ReportHeaderProps {
  operator: ReportOperatorInfo;
  filters: InspectionReportFilters;
  onFiltersChange: (next: InspectionReportFilters) => void;
  availableBatches: string[];
  params: ReportInspectionParams;
  observedDeltaEThreshold: number | null;
  observedRequiredPrecision: number | null;
  hasRecords: boolean;
  onExportCsv: () => void;
  onPrint: () => void;
}

const periodLabels: Record<ReportPeriodFilter, string> = {
  all: "Todo o histórico",
  today: "Hoje",
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
  custom: "Período personalizado",
};

const fabricLabels: Record<ReportFabricFilter, string> = {
  all: "Todos (Liso + Detalhado)",
  plain: "Tecido Liso (OpenCV · CIEDE2000)",
  patterned: "Tecido Detalhado (Anomalib · PatchCore)",
};

export const ReportHeader = ({
  operator,
  filters,
  onFiltersChange,
  availableBatches,
  params,
  observedDeltaEThreshold,
  observedRequiredPrecision,
  hasRecords,
  onExportCsv,
  onPrint,
}: ReportHeaderProps) => {
  const periodSummary =
    filters.period === "custom"
      ? `${filters.customStart || "--"} até ${filters.customEnd || "--"}`
      : periodLabels[filters.period];

  const batchSummary = filters.batchCode || "Todos os lotes";
  const generatedAt = new Date().toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const deltaELimit = observedDeltaEThreshold ?? params.deltaE ?? null;
  const requiredPrecision =
    observedRequiredPrecision ?? params.requiredPrecisionPercent ?? null;
  const hasActiveFilters =
    filters.period !== "all" ||
    filters.batchCode !== "" ||
    filters.fabricType !== "all";

  const handleResetFilters = () => {
    onFiltersChange({
      period: "all",
      customStart: "",
      customEnd: "",
      batchCode: "",
      fabricType: "all",
    });
  };

  return (
    <div className="space-y-4">
      <DialogHeader className="space-y-0">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4">
          <div className="space-y-1">
            <DialogTitle className="text-lg font-semibold tracking-tight text-stone-900">
              Relatório Detalhado de Inspeção
            </DialogTitle>
            <DialogDescription className="text-xs text-stone-500">
              Consolidado técnico de qualidade têxtil — Tecidos Lisos (OpenCV · CIEDE2000) e Detalhados (Anomalib · PatchCore)
            </DialogDescription>
          </div>

          <div data-no-print className="flex flex-wrap items-center gap-2 pr-6">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={!hasRecords}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-stone-500" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-900 bg-stone-900 px-3 text-xs font-medium text-white transition-colors hover:bg-stone-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir / PDF
            </button>
          </div>
        </div>
      </DialogHeader>

      {/* Metadados do cabeçalho (sempre visíveis na tela e na impressão) */}
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 bg-stone-50/70 p-3.5 text-xs md:grid-cols-4">
        <div>
          <span className="block text-[11px] font-medium text-stone-500">
            Período
          </span>
          <span className="mt-0.5 block font-medium text-stone-900">
            {periodSummary}
          </span>
          <span className="mt-0.5 block text-[11px] text-stone-400">
            Gerado em <span className="font-mono">{generatedAt}</span>
          </span>
        </div>

        <div>
          <span className="block text-[11px] font-medium text-stone-500">
            Operador
          </span>
          <span className="mt-0.5 block truncate font-medium text-stone-900">
            {operator.name}
          </span>
          <span className="mt-0.5 block text-[11px] text-stone-500">
            {operator.code ? (
              <span className="font-mono">{operator.code}</span>
            ) : (
              "Sem código"
            )}
            {operator.shift ? ` · Turno ${operator.shift}` : ""}
          </span>
        </div>

        <div>
          <span className="block text-[11px] font-medium text-stone-500">
            Lote
          </span>
          <span
            className={`mt-0.5 block truncate font-medium text-stone-900 ${
              filters.batchCode ? "font-mono" : ""
            }`}
          >
            {batchSummary}
          </span>
          {params.activeBatchCode && !filters.batchCode && (
            <span className="mt-0.5 block truncate text-[11px] text-stone-500">
              Ativo: <span className="font-mono">{params.activeBatchCode}</span>
            </span>
          )}
        </div>

        <div>
          <span className="block text-[11px] font-medium text-stone-500">
            Tipo de tecido
          </span>
          <span className="mt-0.5 block font-medium text-stone-900">
            {fabricLabels[filters.fabricType]}
          </span>
        </div>
      </div>

      {/* Parâmetros utilizados na inspeção */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-stone-600">
          <SlidersHorizontal className="h-3.5 w-3.5 text-stone-400" />
          Parâmetros de inspeção:
        </span>

        <span className="text-stone-600">
          Limite ΔE:{" "}
          <strong className="font-mono font-semibold text-stone-900">
            {deltaELimit !== null ? `≤ ${deltaELimit}` : "Não informado"}
          </strong>
        </span>

        <span className="text-stone-600">
          Precisão mín.:{" "}
          <strong className="font-mono font-semibold text-stone-900">
            {requiredPrecision !== null ? `${requiredPrecision}%` : "Não informada"}
          </strong>
        </span>

        {params.sampleAreaWidthPercent != null &&
          params.sampleAreaHeightPercent != null && (
            <span className="text-stone-600">
              Área ROI:{" "}
              <strong className="font-mono font-semibold text-stone-900">
                {params.sampleAreaWidthPercent}% × {params.sampleAreaHeightPercent}%
              </strong>
              {params.samplePoints != null && (
                <span className="text-stone-500">
                  {" "}
                  (<span className="font-mono">{params.samplePoints}</span> pts)
                </span>
              )}
            </span>
          )}

        {params.anomalibThresholdMult != null && (
          <span className="text-stone-600">
            Limiar Anomalib:{" "}
            <strong className="font-mono font-semibold text-stone-900">
              {Number(params.anomalibThresholdMult).toFixed(2)}×
            </strong>
          </span>
        )}
      </div>

      {/* Filtros interativos (ocultos na impressão) */}
      <div
        data-no-print
        className="rounded-xl border border-stone-200 bg-stone-50/50 p-3 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600">
            <Filter className="h-3.5 w-3.5 text-stone-400" />
            Filtros do relatório
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 transition-colors hover:text-stone-900"
            >
              <RotateCcw className="h-3 w-3" />
              Limpar filtros
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-stone-500">
              Período
            </span>
            <select
              aria-label="Filtrar por período"
              value={filters.period}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  period: e.target.value as ReportPeriodFilter,
                })
              }
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-stone-900 focus:outline-none"
            >
              <option value="all">Todo o histórico</option>
              <option value="today">Hoje</option>
              <option value="7d">Últimos 7 dias</option>
              <option value="30d">Últimos 30 dias</option>
              <option value="custom">Personalizado</option>
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-stone-500">
              Lote
            </span>
            <select
              aria-label="Filtrar por lote"
              value={filters.batchCode}
              onChange={(e) =>
                onFiltersChange({ ...filters, batchCode: e.target.value })
              }
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-stone-900 focus:outline-none"
            >
              <option value="">Todos os lotes ({availableBatches.length})</option>
              {availableBatches.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1">
            <span className="block text-[11px] font-medium text-stone-500">
              Tipo de tecido
            </span>
            <select
              aria-label="Filtrar por tipo de tecido"
              value={filters.fabricType}
              onChange={(e) =>
                onFiltersChange({
                  ...filters,
                  fabricType: e.target.value as ReportFabricFilter,
                })
              }
              className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-stone-900 focus:outline-none"
            >
              <option value="all">Todos os tecidos</option>
              <option value="plain">Tecido Liso (OpenCV)</option>
              <option value="patterned">Tecido Detalhado (Anomalib)</option>
            </select>
          </label>
        </div>

        {filters.period === "custom" && (
          <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-stone-500">
                Data inicial
              </span>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="date"
                  value={filters.customStart}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, customStart: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-8 pr-2.5 text-xs text-stone-800 focus:border-stone-900 focus:outline-none"
                />
              </div>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-stone-500">
                Data final
              </span>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="date"
                  value={filters.customEnd}
                  min={filters.customStart || undefined}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, customEnd: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-8 pr-2.5 text-xs text-stone-800 focus:border-stone-900 focus:outline-none"
                />
              </div>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
