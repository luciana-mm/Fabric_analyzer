"use client";

import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";

interface ApprovalVerdictBarProps {
  totalReadings: number;
  totalBatches: number;
  approvedReadings: number;
  rejectedReadings: number;
  approvalRate: number;
  rejectionRate: number;
}

export const ApprovalVerdictBar = ({
  totalReadings,
  totalBatches,
  approvedReadings,
  rejectedReadings,
  approvalRate,
  rejectionRate,
}: ApprovalVerdictBarProps) => {
  const verdict =
    totalReadings === 0
      ? {
          label: "Sem leituras",
          description: "Nenhuma leitura registrada para os filtros selecionados.",
          badgeClass: "border-stone-200 bg-stone-100 text-stone-600",
          rateClass: "text-stone-700",
          Icon: MinusCircle,
        }
      : rejectedReadings === 0
        ? {
            label: "Aprovado",
            description: "Todas as leituras atendem aos parâmetros de qualidade configurados.",
            badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
            rateClass: "text-emerald-700",
            Icon: CheckCircle2,
          }
        : approvedReadings === 0
          ? {
              label: "Reprovado",
              description: "Todas as leituras apresentaram desvios ou defeitos acima do limite.",
              badgeClass: "border-rose-200 bg-rose-50 text-rose-700",
              rateClass: "text-rose-700",
              Icon: XCircle,
            }
          : {
              label: approvalRate >= 90 ? "Aprovado com ressalvas" : "Reprovado",
              description: "Foram encontradas leituras fora do padrão no conjunto analisado.",
              badgeClass:
                approvalRate >= 90
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-rose-200 bg-rose-50 text-rose-700",
              rateClass:
                approvalRate >= 90 ? "text-emerald-700" : "text-rose-700",
              Icon: approvalRate >= 90 ? CheckCircle2 : XCircle,
            };

  const VerdictIcon = verdict.Icon;

  return (
    <section className="report-card rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Veredito geral
            </h3>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${verdict.badgeClass}`}
            >
              <VerdictIcon className="h-3.5 w-3.5" />
              {verdict.label}
            </span>
          </div>
          <p className="text-xs text-stone-500">{verdict.description}</p>
        </div>

        <div className="text-right">
          <span className="block text-[11px] font-medium text-stone-500">
            Taxa de aprovação
          </span>
          <span className={`font-mono text-2xl font-bold ${verdict.rateClass}`}>
            {approvalRate.toFixed(1).replace(".", ",")}%
          </span>
        </div>
      </div>

      {/* Barra única neutra de aprovação */}
      <div className="mt-3.5 space-y-2">
        <div
          className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200"
          role="progressbar"
          aria-valuenow={approvalRate}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Taxa de aprovação das leituras"
        >
          <div
            className="h-full rounded-full bg-stone-800 transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, approvalRate))}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="font-mono font-semibold text-emerald-700">
                {approvedReadings.toLocaleString("pt-BR")}
              </strong>{" "}
              {approvedReadings === 1 ? "leitura aprovada" : "leituras aprovadas"}
            </span>
            <span>
              <strong
                className={`font-mono font-semibold ${
                  rejectedReadings > 0 ? "text-rose-700" : "text-stone-700"
                }`}
              >
                {rejectedReadings.toLocaleString("pt-BR")}
              </strong>{" "}
              {rejectedReadings === 1 ? "leitura reprovada" : "leituras reprovadas"}{" "}
              <span className="font-mono text-stone-400">
                ({rejectionRate.toFixed(1).replace(".", ",")}%)
              </span>
            </span>
          </div>

          <span className="text-stone-500">
            <strong className="font-mono font-semibold text-stone-900">
              {totalReadings.toLocaleString("pt-BR")}
            </strong>{" "}
            {totalReadings === 1 ? "leitura" : "leituras"} em{" "}
            <strong className="font-mono font-semibold text-stone-900">
              {totalBatches.toLocaleString("pt-BR")}
            </strong>{" "}
            {totalBatches === 1 ? "lote" : "lotes"}
          </span>
        </div>
      </div>
    </section>
  );
};
