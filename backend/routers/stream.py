import asyncio
import logging
import time
from typing import Optional

import cv2
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

from detector import to_grayscale

try:
    import runtime_state as rt
    from schemas import HealthResponse
except ImportError:
    import backend.runtime_state as rt
    from backend.schemas import HealthResponse

_log = logging.getLogger("backend.routers.stream")

router = APIRouter()


def _get_active_zoom_jpeg() -> Optional[bytes]:
    """Retorna o frame JPEG atual aplicando zoom digital se estiver > 1.0x."""
    with rt.detector_lock:
        zoom_level = float(getattr(rt.current_detector_config, "digital_zoom", 1.0) or 1.0)

    if zoom_level <= 1.01:
        with rt.camera_state.lock:
            return rt.camera_state.latest_frame

    bgr = rt.camera_state.get_bgr_frame()
    if bgr is None:
        return None
    zoomed = rt.apply_digital_zoom(bgr, zoom_level)
    ok, jpg = cv2.imencode(".jpg", zoomed, [int(cv2.IMWRITE_JPEG_QUALITY), rt.JPEG_QUALITY])
    return jpg.tobytes() if ok else None


@router.get(
    "/health",
    response_model=HealthResponse,
    tags=["Sistema"],
    summary="Verifica a integridade do serviço e da câmera",
)
def health() -> JSONResponse:
    active_info = rt.camera_state.get_active_info()
    last_ts = active_info.get("lastFrameTs") or 0.0
    age_seconds = max(0.0, time.time() - last_ts) if last_ts else None
    return JSONResponse(
        {
            "connected": active_info["connected"],
            "last_frame_age_seconds": age_seconds,
            "camera_ip": rt.CAMERA_IP,
            "camera_channel": active_info["channel"],
            "active_camera": active_info,
        }
    )


@router.get("/stream.mjpg", tags=["Streaming"], summary="Stream MJPEG bruto da câmera ativa do operário")
async def stream_mjpeg(request: Request) -> StreamingResponse:
    boundary = "frame"

    async def frame_generator():
        frame_interval = 1.0 / rt.OUTPUT_FPS if rt.OUTPUT_FPS > 0 else 0.08
        rt.camera_state.register_client()
        try:
            while rt.camera_state.running:
                if await request.is_disconnected():
                    break

                with rt.camera_state.lock:
                    age = time.time() - rt.camera_state.last_frame_ts if rt.camera_state.last_frame_ts else 999.0
                frame = _get_active_zoom_jpeg()

                if frame is None or age > 6.0:
                    frame = rt.camera_state.build_status_frame(
                        "Conectando ao stream da camera..."
                        if frame is None
                        else "Sinal interrompido - reconectando..."
                    )

                yield (
                    b"--" + boundary.encode() + b"\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    b"Content-Length: " + str(len(frame)).encode() + b"\r\n\r\n"
                    + frame
                    + b"\r\n"
                )
                await asyncio.sleep(frame_interval)
        except asyncio.CancelledError:
            pass
        finally:
            rt.camera_state.unregister_client()

    return StreamingResponse(
        frame_generator(),
        media_type=f"multipart/x-mixed-replace; boundary={boundary}",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@router.get(
    "/stream-analyzed.mjpg",
    tags=["Streaming"],
    summary="Stream MJPEG analisado em tempo real pelo motor de Visão Computacional",
)
async def stream_analyzed_mjpeg(
    request: Request,
    w: Optional[int] = None,
    h: Optional[int] = None,
    apenas_area: Optional[bool] = None,
    estampado: Optional[bool] = None,
    linha_orientacao: Optional[str] = None,
    linha_posicao_percent: Optional[int] = None,
    anomalib_threshold_mult: Optional[float] = None,
    mostrar_heatmap: Optional[bool] = None,
) -> StreamingResponse:
    with rt.detector_lock:
        if w is not None:
            rt.current_detector_config.w = max(5, min(100, int(w)))
        if h is not None:
            rt.current_detector_config.h = max(5, min(100, int(h)))
        if apenas_area is not None:
            rt.current_detector_config.apenas_area = bool(apenas_area)
        else:
            rt.current_detector_config.apenas_area = False
        if estampado is not None:
            rt.current_detector_config.estampado = bool(estampado)
            rt.resolve_detector_for_config(rt.current_detector_config.estampado)
        if linha_orientacao in ("vertical", "horizontal"):
            rt.current_detector_config.linha_orientacao = linha_orientacao
        if linha_posicao_percent is not None:
            rt.current_detector_config.linha_posicao_percent = max(0, min(100, int(linha_posicao_percent)))
        if anomalib_threshold_mult is not None:
            rt.current_detector_config.anomalib_threshold_mult = max(0.5, min(2.5, float(anomalib_threshold_mult)))
        if mostrar_heatmap is not None:
            rt.current_detector_config.mostrar_heatmap = bool(mostrar_heatmap)
        elif rt.current_detector_config.apenas_area:
            rt.current_detector_config.mostrar_heatmap = False

    boundary = "frame"

    async def analyzed_frame_generator():
        frame_interval = 1.0 / rt.OUTPUT_FPS if rt.OUTPUT_FPS > 0 else 0.08
        rt.camera_state.register_client()
        try:
            while rt.camera_state.running:
                if await request.is_disconnected():
                    break

                with rt.camera_state.lock:
                    age = time.time() - rt.camera_state.last_frame_ts if rt.camera_state.last_frame_ts else 999.0
                jpg_bytes = rt.pipeline_state.get_frame()

                if jpg_bytes is None or age > 6.0:
                    jpg_bytes = rt.camera_state.build_status_frame(
                        "Conectando ao stream da camera..."
                        if jpg_bytes is None
                        else "Sinal interrompido - reconectando..."
                    )

                yield (
                    b"--" + boundary.encode() + b"\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    b"Content-Length: " + str(len(jpg_bytes)).encode() + b"\r\n\r\n"
                    + jpg_bytes
                    + b"\r\n"
                )
                await asyncio.sleep(frame_interval)
        except asyncio.CancelledError:
            pass
        finally:
            rt.camera_state.unregister_client()

    return StreamingResponse(
        analyzed_frame_generator(),
        media_type=f"multipart/x-mixed-replace; boundary={boundary}",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@router.get("/stream-grayscale.mjpg", tags=["Streaming"], summary="Stream MJPEG em tons de cinza")
async def stream_grayscale_mjpeg(request: Request) -> StreamingResponse:
    boundary = "frame"

    async def grayscale_frame_generator():
        frame_interval = 1.0 / rt.OUTPUT_FPS if rt.OUTPUT_FPS > 0 else 0.08
        rt.camera_state.register_client()
        try:
            while rt.camera_state.running:
                if await request.is_disconnected():
                    break

                gray_bytes = rt.camera_state.get_grayscale_jpeg(to_grayscale)
                if gray_bytes is None:
                    await asyncio.sleep(0.1)
                    continue

                yield (
                    b"--" + boundary.encode() + b"\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    b"Content-Length: " + str(len(gray_bytes)).encode() + b"\r\n\r\n"
                    + gray_bytes
                    + b"\r\n"
                )
                await asyncio.sleep(frame_interval)
        except asyncio.CancelledError:
            pass
        finally:
            rt.camera_state.unregister_client()

    return StreamingResponse(
        grayscale_frame_generator(),
        media_type=f"multipart/x-mixed-replace; boundary={boundary}",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


@router.get("/snapshot.jpg", tags=["Streaming"], summary="Captura um frame JPEG instantâneo da câmera ativa")
def snapshot() -> Response:
    frame_bytes = _get_active_zoom_jpeg()

    if frame_bytes is None:
        raise HTTPException(status_code=503, detail="Nenhum frame disponivel no momento")

    return Response(content=frame_bytes, media_type="image/jpeg")
