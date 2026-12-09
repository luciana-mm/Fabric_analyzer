"use client";

import { useCallback, useEffect, useState } from "react";
import { Flashlight, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { getCameraProxyUrl } from "@/lib/camera-proxy";

export interface CameraControlsBarProps {
  className?: string;
  showAutoFlash?: boolean;
  autoFlashOnStart?: boolean;
  onAutoFlashChange?: (enabled: boolean) => void;
  flashActiveExternal?: boolean;
  onFlashActiveChange?: (active: boolean) => void;
}

export const CameraControlsBar = ({
  className = "",
  showAutoFlash = false,
  autoFlashOnStart = false,
  onAutoFlashChange,
  flashActiveExternal,
  onFlashActiveChange,
}: CameraControlsBarProps) => {
  const [supportsFlash, setSupportsFlash] = useState<boolean>(true);
  const [internalFlashActive, setInternalFlashActive] = useState<boolean>(false);
  const [flashBusy, setFlashBusy] = useState<boolean>(false);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [zoomMode, setZoomMode] = useState<"hardware" | "digital">("digital");
  const [zoomBusy, setZoomBusy] = useState<boolean>(false);

  const flashActive =
    flashActiveExternal !== undefined ? flashActiveExternal : internalFlashActive;

  const setFlashActive = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === "function" ? next(flashActive) : next;
      setInternalFlashActive(resolved);
      onFlashActiveChange?.(resolved);
    },
    [flashActive, onFlashActiveChange],
  );

  useEffect(() => {
    let active = true;
    fetch(`${getCameraProxyUrl()}/dvr/active-camera/controls`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setSupportsFlash(Boolean(data.supportsFlash));
        if (typeof data.zoomLevel === "number") {
          setZoomLevel(Number(data.zoomLevel.toFixed(2)));
        }
        if (data.zoomMode === "hardware" || data.zoomMode === "digital") {
          setZoomMode(data.zoomMode);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleToggleFlash = useCallback(async () => {
    setFlashBusy(true);
    try {
      const response = await fetch(`${getCameraProxyUrl()}/dvr/active-camera/flash`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle" }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success) {
        setFlashActive((prev) => !prev);
        toast.success("Flash alternado no celular");
      } else {
        toast.warning("Flash indisponível", {
          description:
            data.message ||
            "Não foi possível acionar o flash. Verifique se o DroidCam está conectado e permite controle de LED.",
        });
      }
    } catch {
      toast.error("Erro ao comunicar com o backend da câmera.");
    } finally {
      setFlashBusy(false);
    }
  }, [setFlashActive]);

  const handleZoomAction = useCallback(
    async (action: "in" | "out" | "set" | "reset", level?: number) => {
      setZoomBusy(true);
      try {
        const response = await fetch(`${getCameraProxyUrl()}/dvr/active-camera/zoom`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, level }),
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok && data.success) {
          if (typeof data.zoomLevel === "number") {
            setZoomLevel(Number(data.zoomLevel.toFixed(2)));
          }
          if (data.mode === "hardware" || data.mode === "digital") {
            setZoomMode(data.mode);
          }
        } else {
          toast.warning("Não foi possível ajustar o zoom.");
        }
      } catch {
        toast.error("Erro ao ajustar o zoom da câmera.");
      } finally {
        setZoomBusy(false);
      }
    },
    [],
  );

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void handleToggleFlash()}
          disabled={flashBusy || !supportsFlash}
          title={
            supportsFlash
              ? "Alternar lanterna/flash do celular (DroidCam)"
              : "Flash remoto disponível apenas para câmera HTTP/DroidCam"
          }
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            flashActive
              ? "border-stone-900 bg-stone-900 text-white hover:bg-stone-800"
              : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
          }`}
        >
          <Flashlight className="h-3.5 w-3.5" />
          {flashBusy ? "Enviando..." : flashActive ? "Flash Ligado" : "Alternar Flash"}
        </button>

        {showAutoFlash && supportsFlash && onAutoFlashChange && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-stone-600">
            <Switch
              checked={autoFlashOnStart}
              onCheckedChange={onAutoFlashChange}
              aria-label="Ligar flash automaticamente ao iniciar inspeção"
            />
            <span>Auto-flash ao iniciar</span>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-stone-500">
          Zoom ({zoomMode === "hardware" ? "Óptico" : "Digital"})
        </span>

        <button
          type="button"
          onClick={() => void handleZoomAction("out")}
          disabled={zoomBusy || zoomLevel <= 1.0}
          aria-label="Diminuir zoom"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>

        <input
          type="range"
          min={1.0}
          max={3.0}
          step={0.25}
          value={zoomLevel}
          onChange={(e) => {
            const next = Number(e.target.value);
            setZoomLevel(next);
            void handleZoomAction("set", next);
          }}
          aria-label="Ajustar nível de zoom"
          className="h-1.5 w-24 cursor-pointer rounded-lg bg-stone-200 accent-stone-900"
        />

        <button
          type="button"
          onClick={() => void handleZoomAction("in")}
          disabled={zoomBusy || zoomLevel >= 3.0}
          aria-label="Aumentar zoom"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-stone-200 bg-white text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>

        <span className="min-w-[40px] text-right font-mono text-xs font-semibold text-stone-900">
          {zoomLevel.toFixed(2).replace(/\.00$/, ".0")}×
        </span>

        {zoomLevel > 1.01 && (
          <button
            type="button"
            onClick={() => void handleZoomAction("reset")}
            disabled={zoomBusy}
            title="Voltar zoom para 1.0×"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
          >
            <RotateCcw className="h-3 w-3" />
            1×
          </button>
        )}
      </div>
    </div>
  );
};
