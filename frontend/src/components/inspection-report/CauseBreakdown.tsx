"use client";

import { AlertTriangle, BarChart2, Tags } from "lucide-react";
import type {
  DefectTypeBreakdownItem,
  DefectsTimelinePoint,
  FailureCauseItem,
} from "./types";

interface CauseBreakdownProps {
  failureCauses: FailureCauseItem[];
  totalFailureCauseOccurrences: number;
  rejectedReadings: number;
  defectTypes: DefectTypeBreakdownItem[];
  timeline: DefectsTimelinePoint[];
}

const DefectsTimelineChart = ({ timeline }: { timeline: DefectsTimelinePoint[] }) => {
  if (timeline.length === 0) {
    return (
      <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-stone-200 bg-stone-50/50 text-xs text-stone-500">
        Sem dados suficientes para traçar a evolução temporal de defeitos.
      </div>
    );
  }

  const maxDefects = Math.max(1, ...timeline.map((p) => p.defects));
  const chartWidth = 560;
  const chartHeight = 148;
  const padLeft = 30;
  const padRight = 12;
  const padTop = 14;
  const padBottom = 26;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;
  const slotW = plotW / timeline.length;
  const barW = Math.min(28, Math.max(8, slotW * 0.56));
  const yTicks = [0, Math.ceil(maxDefects / 2), maxDefects].filter(
    (v, idx, arr) => arr.indexOf(v) === idx,
  );
  const labelEvery = timeline.length > 10 ? 2 : 1;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        className="h-40 w-full min-w-[360px]"
        role="img"
        aria-label="Gráfico de defeitos detectados ao longo do tempo"
      >
        {/* Linhas de grade horizontais */}
        {yTicks.map((tick) => {
          const y = padTop + plotH - (tick / maxDefects) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={chartWidth - padRight}
                y2={y}
                stroke="#e7e5e4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill="#78716c"
                fontSize="9"
                fontFamily="var(--font-mono), monospace"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Barras neutras por ponto temporal */}
        {timeline.map((point, index) => {
          const barH =
            point.defects === 0
              ? 2
              : Math.max(4, (point.defects / maxDefects) * plotH);
          const x = padLeft + index * slotW + (slotW - barW) / 2;
          const y = padTop + plotH - barH;
          const showXLabel =
            index % labelEvery === 0 || index === timeline.length - 1;

          return (
            <g key={point.id}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={2.5}
                fill={point.defects > 0 ? "#44403c" : "#d6d3d1"}
              >
                <title>
                  {`${point.fullLabel}: ${point.defects} defeito(s) em ${point.readings} leitura(s)`}
                </title>
              </rect>
              {point.defects > 0 && (
                <text
                  x={x + barW / 2}
                  y={Math.max(10, y - 4)}
                  textAnchor="middle"
                  fill="#292524"
                  fontSize="9"
                  fontWeight="600"
                  fontFamily="var(--font-mono), monospace"
                >
                  {point.defects}
                </text>
              )}
              {showXLabel && (
                <text
                  x={x + barW / 2}
                  y={chartHeight - 7}
                  textAnchor="middle"
                  fill="#78716c"
                  fontSize="9"
                  fontFamily="var(--font-mono), monospace"
                >
                  {point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const CauseBreakdown = ({
  failureCauses,
  totalFailureCauseOccurrences,
  rejectedReadings,
  defectTypes,
  timeline,
}: CauseBreakdownProps) => {
  const hasAnyCause = totalFailureCauseOccurrences > 0;
  const totalClassifiedDefects = defectTypes.reduce((s, d) => s + d.count, 0);

  return (
    <section className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Causas de falha agrupadas em 4 categorias */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              <AlertTriangle className="h-3.5 w-3.5 text-stone-400" />
              Causas de falha agrupadas
            </h3>
            {hasAnyCause && (
              <span className="font-mono text-[11px] text-stone-500">
                {rejectedReadings}{" "}
                {rejectedReadings === 1 ? "leitura reprovada" : "leituras reprovadas"}
              </span>
            )}
          </div>

          {!hasAnyCause ? (
            <div className="rounded-lg border border-dashed border-stone-200 bg-stone-50/50 px-3.5 py-6 text-center text-xs text-stone-500">
              Nenhuma causa de falha registrada para o filtro atual.
            </div>
          ) : (
            <div className="space-y-3">
              {failureCauses.map((cause) => (
                <div key={cause.key} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-800">
                      {cause.label}
                    </span>
                    <span className="shrink-0 font-mono text-xs">
                      <strong
                        className={
                          cause.count > 0 ? "text-rose-700" : "text-stone-400"
                        }
                      >
                        {cause.count}
                      </strong>
                      <span className="text-stone-400">
                        {" "}
                        · {cause.percentage.toFixed(1).replace(".", ",")}%
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                    <div
                      className="h-full rounded-full bg-stone-700 transition-all duration-300"
                      style={{ width: `${Math.min(100, cause.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
              {totalFailureCauseOccurrences > rejectedReadings && (
                <p className="pt-1 text-[11px] text-stone-400">
                  Uma mesma leitura pode acumular mais de uma categoria (ex.: cor fora do limite e falha física).
                </p>
              )}
            </div>
          )}
        </div>

        {/* Quebra por tipo de defeito (preparada para YOLO) */}
        <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
              <Tags className="h-3.5 w-3.5 text-stone-400" />
              Quebra por tipo de defeito
            </h3>
            <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[10px] font-medium text-stone-500">
              Estrutura pronta para YOLO
            </span>
          </div>

          <div className="space-y-2.5">
            {defectTypes.map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-stone-800">
                    {item.label}
                  </span>
                  <span className="shrink-0 font-mono text-xs">
                    <strong
                      className={
                        item.count > 0 ? "text-stone-900" : "text-stone-400"
                      }
                    >
                      {item.count}
                    </strong>
                    <span className="text-stone-400">
                      {" "}
                      · {item.percentage.toFixed(1).replace(".", ",")}%
                    </span>
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
                  <div
                    className="h-full rounded-full bg-stone-600 transition-all duration-300"
                    style={{ width: `${Math.min(100, item.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {totalClassifiedDefects === 0 && (
            <p className="mt-3 text-[11px] text-stone-400">
              Classes de defeito serão preenchidas automaticamente conforme novas inspeções OpenCV, Anomalib ou YOLO forem registradas.
            </p>
          )}
        </div>
      </div>

      {/* Gráfico de defeitos ao longo do tempo */}
      <div className="report-card rounded-xl border border-stone-200 bg-white p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
            <BarChart2 className="h-3.5 w-3.5 text-stone-400" />
            Defeitos ao longo do tempo
          </h3>
          <span className="text-[11px] text-stone-400">
            Passe o cursor sobre cada barra para ver o detalhe
          </span>
        </div>
        <DefectsTimelineChart timeline={timeline} />
      </div>
    </section>
  );
};
