"use client";

import { useState } from "react";
import { Camera, ImageOff, X } from "lucide-react";
import { getCameraProxyUrl } from "@/lib/camera-proxy";
import { DEFECT_CLASS_LABELS, type DefectEvidenceItem } from "./types";

interface DefectEvidenceGalleryProps {
  evidences: DefectEvidenceItem[];
}

const resolveSnapshotSrc = (url: string): string => {
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) {
    return url;
  }
  const base = getCameraProxyUrl().replace(/\/+$/, "");
  const path = url.startsWith("/") ? url : `/${url}`;
  return `${base}${path}`;
};

const formatCaptureTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const DefectEvidenceGallery = ({
  evidences,
}: DefectEvidenceGalleryProps) => {
  const [selected, setSelected] = useState<DefectEvidenceItem | null>(null);
  const [brokenUrls, setBrokenUrls] = useState<Record<string, boolean>>({});

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
          <Camera className="h-3.5 w-3.5 text-stone-400" />
          Evidências visuais (frames com defeito)
        </h3>
        <span className="font-mono text-xs text-stone-500">
          {evidences.length}{" "}
          {evidences.length === 1 ? "recorte salvo" : "recortes salvos"}
        </span>
      </div>

      {evidences.length === 0 ? (
        <div className="report-card flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-200 bg-stone-50/50 px-4 py-7 text-center">
          <ImageOff className="h-5 w-5 text-stone-400" />
          <p className="mt-2 text-xs font-medium text-stone-700">
            Nenhum recorte de defeito salvo para os registros filtrados
          </p>
          <p className="mt-1 max-w-md text-[11px] text-stone-500">
            Quando um defeito cruzar a linha de contagem em novas inspeções, a miniatura do frame será capturada automaticamente pelo backend e exibida aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {evidences.slice(0, 16).map((item) => {
            const src = resolveSnapshotSrc(item.url);
            const isBroken = Boolean(brokenUrls[item.filename]);
            const labelText =
              DEFECT_CLASS_LABELS[item.label] ?? item.label ?? "Anomalia";

            return (
              <button
                key={item.filename}
                type="button"
                onClick={() => !isBroken && setSelected(item)}
                className="report-card group overflow-hidden rounded-xl border border-stone-200 bg-white text-left transition-colors hover:border-stone-400"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
                  {isBroken ? (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-2 text-center text-[11px] text-stone-400">
                      <ImageOff className="h-4 w-4" />
                      <span>Imagem indisponível</span>
                    </div>
                  ) : (
                    <img
                      src={src}
                      alt={`Evidência de ${labelText} no lote ${item.batchCode}`}
                      loading="lazy"
                      onError={() =>
                        setBrokenUrls((prev) => ({
                          ...prev,
                          [item.filename]: true,
                        }))
                      }
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                    />
                  )}
                  <span className="absolute left-2 top-2 rounded-md border border-stone-200/80 bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-stone-800 backdrop-blur-sm">
                    {labelText}
                  </span>
                  {item.confidence !== null && (
                    <span className="absolute right-2 top-2 rounded-md bg-stone-900/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
                      {(item.confidence * 100).toFixed(0)}%
                    </span>
                  )}
                </div>

                <div className="space-y-0.5 p-2.5">
                  <p className="truncate font-mono text-[11px] font-semibold text-stone-900">
                    {item.batchCode}
                  </p>
                  <p className="font-mono text-[10px] text-stone-500">
                    {formatCaptureTime(item.captured_at || item.analyzedAt)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Visualização ampliada (lightbox) */}
      {selected && (
        <div
          data-no-print
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="relative max-w-2xl overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-stone-200 px-4 py-3">
              <div>
                <p className="text-xs font-semibold text-stone-900">
                  {DEFECT_CLASS_LABELS[selected.label] ?? selected.label}{" "}
                  {selected.confidence !== null && (
                    <span className="font-mono text-stone-500">
                      ({(selected.confidence * 100).toFixed(0)}%)
                    </span>
                  )}
                </p>
                <p className="text-[11px] text-stone-500">
                  Lote <span className="font-mono font-medium text-stone-800">{selected.batchCode}</span>{" "}
                  · <span className="font-mono">{formatCaptureTime(selected.captured_at || selected.analyzedAt)}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Fechar pré-visualização"
                className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-stone-950 p-3">
              <img
                src={resolveSnapshotSrc(selected.url)}
                alt={`Evidência ampliada ${selected.filename}`}
                className="max-h-[70vh] w-auto max-w-full rounded object-contain mx-auto"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
