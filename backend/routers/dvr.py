import asyncio
import time
from typing import Optional
import urllib.error
import urllib.parse
import urllib.request

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from detector import Visualizer
from dvr_adapters import DvrAdapterFactory
from dvr_types import DvrBrand, DvrDeviceConfig

try:
    import runtime_state as rt
    from schemas import (
        DvrActiveCameraResponse,
        DvrDiscoverResponse,
        DvrEventsResponse,
        DvrMonitorStatusResponse,
        DvrSetActiveCameraPayload,
        DvrSetStreamProfilePayload,
    )
except ImportError:
    import backend.runtime_state as rt
    from backend.schemas import (
        DvrActiveCameraResponse,
        DvrDiscoverResponse,
        DvrEventsResponse,
        DvrMonitorStatusResponse,
        DvrSetActiveCameraPayload,
        DvrSetStreamProfilePayload,
    )

router = APIRouter()


@router.post(
    "/dvr/test-connection",
    tags=["CFTV"],
    summary="Testa conectividade e credenciais de um dispositivo DVR/Câmera",
)
def dvr_test_connection(payload: DvrDeviceConfig) -> JSONResponse:
    adapter = DvrAdapterFactory.create(payload)
    result = adapter.test_connection()
    data = result.model_dump(by_alias=True) if hasattr(result, "model_dump") else result.dict(by_alias=True)
    return JSONResponse(data)


@router.post(
    "/dvr/discover",
    response_model=DvrDiscoverResponse,
    tags=["CFTV"],
    summary="Descobre canais e streams disponíveis em um DVR",
)
def dvr_discover_cameras(payload: DvrDeviceConfig) -> JSONResponse:
    adapter = DvrAdapterFactory.create(payload)
    cameras = adapter.discover_cameras()
    items = [
        (cam.model_dump(by_alias=True) if hasattr(cam, "model_dump") else cam.dict(by_alias=True))
        for cam in cameras
    ]
    return JSONResponse({"cameras": items})


@router.get("/dvr/mock/snapshot", tags=["CFTV"], summary="Snapshot sintético do simulador CFTV")
def dvr_mock_snapshot(channel: int = 1) -> Response:
    mock_cfg = DvrDeviceConfig(
        name="Simulador CFTV",
        brand=DvrBrand.MOCK,
        host="127.0.0.1",
        username="admin",
        password="",
        total_channels=max(1, channel),
    )
    adapter = DvrAdapterFactory.create(mock_cfg)
    snap = adapter.capture_snapshot(str(channel))
    return Response(
        content=snap.buffer,
        media_type=snap.mime_type,
        headers={"Cache-Control": "no-store"},
    )


@router.get(
    "/dvr/monitor/status",
    response_model=DvrMonitorStatusResponse,
    tags=["CFTV"],
    summary="Resumo de saúde e circuit-breaker dos dispositivos monitorados",
)
def dvr_monitor_status() -> JSONResponse:
    active_info = rt.camera_state.get_active_info()
    summary = rt.stream_session_manager.get_status_summary(
        active_camera_connected=active_info["connected"],
        last_frame_ts=active_info["lastFrameTs"],
    )
    summary["activeOperatorCamera"] = active_info
    return JSONResponse(summary)


@router.post("/dvr/monitor/check-now", tags=["CFTV"], summary="Executa verificação imediata de saúde dos DVRs")
def dvr_monitor_check_now() -> JSONResponse:
    devices = rt.stream_session_manager.run_check_now()
    events = rt.stream_session_manager.get_events(limit=30)
    return JSONResponse({"devices": devices, "events": events})


@router.get(
    "/dvr/monitor/events",
    response_model=DvrEventsResponse,
    tags=["CFTV"],
    summary="Lista eventos recentes de conexão/reconexão de câmeras",
)
def dvr_monitor_events(limit: int = 50) -> JSONResponse:
    events = rt.stream_session_manager.get_events(limit=limit)
    return JSONResponse({"events": events})


@router.post("/dvr/monitor/register", tags=["CFTV"], summary="Registra um dispositivo DVR/Câmera no Health Monitor")
def dvr_monitor_register(payload: DvrDeviceConfig) -> JSONResponse:
    entry = rt.stream_session_manager.register_device(payload)
    return JSONResponse({"device": entry})


@router.post("/dvr/capture-snapshot", tags=["CFTV"], summary="Captura snapshot sob demanda de um canal DVR")
def dvr_capture_snapshot_endpoint(
    payload: DvrDeviceConfig, channel: str = "1"
) -> JSONResponse:
    snap_data = rt.stream_session_manager.capture_snapshot_on_demand(payload, channel_or_id=channel)
    return JSONResponse(snap_data)


@router.post(
    "/dvr/stream-profile",
    tags=["CFTV"],
    summary="Altera o perfil de stream (main/sub) no monitor",
)
def dvr_set_stream_profile(payload: DvrSetStreamProfilePayload) -> JSONResponse:
    device_id = payload.deviceId
    subtype = payload.subtype
    updated = rt.stream_session_manager.set_stream_subtype(device_id, subtype)
    if not updated:
        raise HTTPException(status_code=404, detail="Dispositivo não encontrado no monitor")
    return JSONResponse({"device": updated})


@router.get(
    "/dvr/active-camera",
    response_model=DvrActiveCameraResponse,
    tags=["CFTV"],
    summary="Retorna qual câmera está atualmente alimentando o Painel do Operário",
)
def dvr_get_active_camera() -> JSONResponse:
    return JSONResponse(rt.camera_state.get_active_info())


@router.post(
    "/dvr/active-camera",
    tags=["CFTV"],
    summary="Troca dinamicamente em tempo de execução a câmera que alimenta o operário e a IA",
)
def dvr_set_active_camera(payload: DvrSetActiveCameraPayload) -> JSONResponse:
    camera_id = payload.cameraId or ""
    camera_name = payload.cameraName or "Câmera Operário"
    channel = payload.channel or "1"
    raw_brand = (payload.brand or "generic").lower()
    brand_str = "generic" if raw_brand in ("generic_rtsp", "generic") else raw_brand
    explicit_url = (payload.streamUrl or "").strip()

    if explicit_url and "***" not in explicit_url:
        stream_url = explicit_url
    elif brand_str == "mock":
        stream_url = f"mock://127.0.0.1/channel/{channel}"
    else:
        try:
            raw_pwd = payload.password or ""
            if raw_pwd.lower() in ("configured", "none", "null"):
                raw_pwd = ""
            if not raw_pwd and brand_str != "droidcam":
                raw_pwd = rt.resolve_dvr_password(
                    payload.dvrId or "",
                    payload.host or rt.CAMERA_IP,
                    int(payload.rtspPort or rt.CAMERA_RTSP_PORT),
                    brand_str,
                )
            dvr_cfg = DvrDeviceConfig(
                id=payload.dvrId or "",
                name=camera_name,
                brand=DvrBrand(brand_str),
                host=payload.host or rt.CAMERA_IP,
                rtsp_port=int(payload.rtspPort or (4747 if brand_str == "droidcam" else rt.CAMERA_RTSP_PORT)),
                http_port=int(payload.httpPort or (4747 if brand_str == "droidcam" else 80)),
                sdk_port=int(payload.sdkPort or 8000),
                username=payload.username or "admin",
                password=raw_pwd,
                total_channels=max(1, int(channel) if channel.isdigit() else 1),
            )
            adapter = DvrAdapterFactory.create(dvr_cfg)
            build_stream_fn = getattr(adapter, "_build_raw_stream_url", None)
            build_rtsp_fn = getattr(adapter, "_build_raw_rtsp_url", None)
            if callable(build_stream_fn):
                stream_url = str(build_stream_fn("main"))
            elif callable(build_rtsp_fn):
                stream_url = str(build_rtsp_fn(channel, "main"))
            else:
                stream_url = str(adapter.get_camera_stream_url(channel, "main"))
        except Exception as err:
            raise HTTPException(status_code=400, detail=f"Configuração de câmera inválida: {err}")

    info = rt.camera_state.switch_camera(
        stream_url=stream_url,
        camera_id=camera_id,
        camera_name=camera_name,
        brand=brand_str,
        channel=channel,
    )
    return JSONResponse({"activeCamera": info})


@router.get(
    "/dvr/channel-stream.mjpg",
    tags=["CFTV"],
    summary="Stream MJPEG individual por canal para o Mosaico Multi-Câmera",
)
async def dvr_channel_stream_mjpeg(
    request: Request,
    camId: str = "",
    dvrId: str = "",
    name: str = "Câmera",
    brand: str = "hikvision",
    host: str = "127.0.0.1",
    port: int = 554,
    httpPort: int = 80,
    user: str = "admin",
    channel: str = "1",
    mode: str = "raw",
) -> StreamingResponse:
    brand_clean = "generic" if brand.lower() in ("generic_rtsp", "generic") else brand.lower()
    password = rt.resolve_dvr_password(dvrId, host, port, brand_clean)

    if brand_clean == "mock":
        stream_url = f"mock://127.0.0.1/channel/{channel}"
    else:
        try:
            dvr_cfg = DvrDeviceConfig(
                id=dvrId or f"{brand_clean}-{host}:{port}",
                name=name,
                brand=DvrBrand(brand_clean),
                host=host,
                rtsp_port=int(port),
                http_port=int(httpPort),
                username=user or "admin",
                password=password,
                total_channels=max(1, int(channel) if str(channel).isdigit() else 1),
            )
            adapter = DvrAdapterFactory.create(dvr_cfg)
            build_stream_fn = getattr(adapter, "_build_raw_stream_url", None)
            build_rtsp_fn = getattr(adapter, "_build_raw_rtsp_url", None)
            if callable(build_stream_fn):
                stream_url = str(build_stream_fn("main"))
            elif callable(build_rtsp_fn):
                stream_url = str(build_rtsp_fn(str(channel), "main"))
            else:
                stream_url = str(adapter.get_camera_stream_url(str(channel), "main"))
        except Exception:
            stream_url = f"rtsp://{user}:{password}@{host}:{port}/Streaming/Channels/{channel}"

    worker_key = f"{brand_clean}:{host}:{port}:{channel}"
    boundary = "frame"

    async def channel_generator():
        frame_interval = 1.0 / rt.OUTPUT_FPS if rt.OUTPUT_FPS > 0 else 0.08
        try:
            while rt.camera_state.running:
                if await request.is_disconnected():
                    break

                is_same_as_operator = rt.camera_state.matches_channel(
                    cam_id=camId,
                    stream_url=stream_url,
                    host=host,
                    channel=str(channel),
                )
                if is_same_as_operator:
                    rt.channel_stream_pool.stop_worker(worker_key)
                    with rt.camera_state.lock:
                        op_frame = rt.camera_state.latest_frame
                        op_age = time.time() - rt.camera_state.last_frame_ts if rt.camera_state.last_frame_ts else 999.0

                    analyzed_frame = rt.pipeline_state.get_frame() if mode == "analyzed" else None
                    if op_frame is not None and op_age <= 6.0:
                        frame_bytes = analyzed_frame if analyzed_frame is not None else op_frame
                    else:
                        frame_bytes = rt.camera_state.build_status_frame(
                            "Conectando ao stream da camera..."
                            if op_frame is None
                            else "Sinal interrompido - reconectando..."
                        )
                else:
                    worker = rt.channel_stream_pool.get_or_create(
                        worker_key=worker_key,
                        stream_url=stream_url,
                        camera_name=name,
                        brand=brand_clean,
                        host=host,
                        port=port,
                        channel=str(channel),
                    )
                    worker.touch()
                    with worker.lock:
                        frame_bytes = worker.latest_frame
                        age = time.time() - worker.last_frame_ts if worker.last_frame_ts else 999.0

                    if frame_bytes is None or age > 8.0:
                        frame_bytes = worker.build_status_frame(
                            "Conectando ao stream da camera..." if age > 8.0 else "Aguardando video..."
                        )
                    elif mode == "analyzed":
                        try:
                            arr = np.frombuffer(frame_bytes, dtype=np.uint8)
                            img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                            if img is not None:
                                with rt.detector_lock:
                                    cfg_dict = (
                                        rt.current_detector_config.model_dump()
                                        if hasattr(rt.current_detector_config, "model_dump")
                                        else rt.current_detector_config.dict()
                                    )
                                h_f, w_f = img.shape[:2]
                                larg = max(2, int(w_f * (cfg_dict.get("w", 60) / 100.0)))
                                alt = max(2, int(h_f * (cfg_dict.get("h", 50) / 100.0)))
                                x0 = max(0, int(w_f / 2 - larg / 2))
                                y0 = max(0, int(h_f / 2 - alt / 2))
                                x1 = min(w_f, x0 + larg)
                                y1 = min(h_f, y0 + alt)
                                drawn = Visualizer.draw_results(img, cfg_dict, [], [], x0, y0, x1, y1)
                                ok_enc, enc_jpg = cv2.imencode(
                                    ".jpg", drawn, [int(cv2.IMWRITE_JPEG_QUALITY), rt.JPEG_QUALITY]
                                )
                                if ok_enc:
                                    frame_bytes = enc_jpg.tobytes()
                        except Exception:
                            pass

                yield (
                    b"--" + boundary.encode() + b"\r\n"
                    b"Content-Type: image/jpeg\r\n"
                    b"Content-Length: " + str(len(frame_bytes)).encode() + b"\r\n\r\n"
                    + frame_bytes
                    + b"\r\n"
                )
                await asyncio.sleep(frame_interval)
        except asyncio.CancelledError:
            pass

    return StreamingResponse(
        channel_generator(),
        media_type=f"multipart/x-mixed-replace; boundary={boundary}",
        headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0"},
    )


class CameraFlashPayload(BaseModel):
    action: str = Field(default="toggle", description="Ação do flash: 'toggle', 'on' ou 'off'")


class CameraZoomPayload(BaseModel):
    action: str = Field(default="set", description="Ação do zoom: 'in', 'out', 'set' ou 'reset'")
    level: Optional[float] = Field(default=None, ge=1.0, le=3.0, description="Nível de zoom (1.0x a 3.0x)")


def _get_active_http_camera_base() -> tuple[str, Optional[str]]:
    """Retorna (brand, base_http_url) da câmera ativa caso ela use HTTP (DroidCam / IP Webcam)."""
    with rt.camera_state.lock:
        brand = (rt.camera_state.active_brand or "").lower()
        raw_url = (rt.camera_state.active_stream_url or "").strip()

    if not raw_url:
        return brand, None

    parsed = urllib.parse.urlparse(raw_url)
    if parsed.scheme in ("http", "https") and parsed.hostname:
        port = parsed.port or (4747 if brand == "droidcam" else 80)
        auth = ""
        if parsed.username:
            pwd = parsed.password or ""
            auth = f"{parsed.username}:{pwd}@"
        return brand, f"{parsed.scheme}://{auth}{parsed.hostname}:{port}"

    return brand, None


def _send_http_camera_cmd(url: str, method: str = "GET", timeout: float = 2.0) -> tuple[bool, int, str]:
    try:
        req = urllib.request.Request(
            url,
            method=method,
            headers={"User-Agent": "FabricAnalyzer-Backend/2.0"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = getattr(resp, "status", 200)
            body = resp.read(256).decode("utf-8", errors="ignore").strip()
            body_lower = body.lower()
            if status >= 400 or any(
                token in body_lower
                for token in ("upgrade", "droidcamx", "not supported", "unauthorized", "forbidden", "404")
            ):
                return False, status, body
            return True, status, body
    except urllib.error.HTTPError as err:
        return False, err.code, str(err)
    except Exception as err:
        return False, 0, str(err)


@router.get(
    "/dvr/active-camera/controls",
    tags=["CFTV"],
    summary="Retorna capacidades e estado atual de controles da câmera ativa (flash e zoom)",
)
def dvr_get_active_camera_controls() -> JSONResponse:
    brand, base_url = _get_active_http_camera_base()
    with rt.detector_lock:
        digital_zoom = round(float(getattr(rt.current_detector_config, "digital_zoom", 1.0) or 1.0), 2)

    return JSONResponse(
        {
            "brand": brand,
            "supportsFlash": bool(base_url),
            "zoomLevel": digital_zoom,
            "zoomMode": "digital" if digital_zoom > 1.01 else "hardware",
        }
    )


@router.post(
    "/dvr/active-camera/flash",
    tags=["CFTV"],
    summary="Aciona/alterna o flash (lanterna LED) do celular no DroidCam / IP Webcam",
)
def dvr_toggle_active_camera_flash(payload: CameraFlashPayload = CameraFlashPayload()) -> JSONResponse:
    brand, base_url = _get_active_http_camera_base()
    if not base_url:
        return JSONResponse(
            status_code=200,
            content={
                "success": False,
                "message": "A câmera ativa não suporta controle de flash via HTTP (disponível para celular DroidCam / IP Webcam).",
            },
        )

    action = (payload.action or "toggle").strip().lower()
    candidates: list[tuple[str, str]] = []
    if action == "on":
        candidates = [
            (f"{base_url}/enabletorch", "GET"),
            (f"{base_url}/cam/1/led_toggle", "GET"),
            (f"{base_url}/v1/camera/torch_toggle", "PUT"),
        ]
    elif action == "off":
        candidates = [
            (f"{base_url}/disabletorch", "GET"),
            (f"{base_url}/cam/1/led_toggle", "GET"),
            (f"{base_url}/v1/camera/torch_toggle", "PUT"),
        ]
    else:
        candidates = [
            (f"{base_url}/cam/1/led_toggle", "GET"),
            (f"{base_url}/v1/camera/torch_toggle", "PUT"),
        ]

    last_detail = ""
    for cmd_url, method in candidates:
        ok, status, body = _send_http_camera_cmd(cmd_url, method=method)
        if ok:
            return JSONResponse(
                {
                    "success": True,
                    "brand": brand,
                    "message": "Comando de flash enviado ao celular.",
                    "detail": body or f"HTTP {status}",
                }
            )
        last_detail = body or f"HTTP {status}"

    return JSONResponse(
        status_code=200,
        content={
            "success": False,
            "brand": brand,
            "message": "O celular não aceitou o comando de flash. Verifique se o app DroidCam está aberto e permite controle de LED.",
            "detail": last_detail,
        },
    )


@router.post(
    "/dvr/active-camera/zoom",
    tags=["CFTV"],
    summary="Ajusta o zoom da câmera ativa (tenta zoom óptico do celular com fallback automático para zoom digital)",
)
def dvr_set_active_camera_zoom(payload: CameraZoomPayload = CameraZoomPayload()) -> JSONResponse:
    brand, base_url = _get_active_http_camera_base()
    action = (payload.action or "set").strip().lower()

    with rt.detector_lock:
        current_zoom = float(getattr(rt.current_detector_config, "digital_zoom", 1.0) or 1.0)

    if action == "reset":
        target_level = 1.0
    elif action == "in":
        target_level = min(3.0, round(current_zoom + 0.25, 2))
    elif action == "out":
        target_level = max(1.0, round(current_zoom - 0.25, 2))
    else:
        target_level = min(3.0, max(1.0, round(float(payload.level if payload.level is not None else current_zoom), 2)))

    # 1. Tenta zoom nativo do celular (DroidCam) quando disponível
    hardware_ok = False
    if base_url and brand == "droidcam":
        if action in ("set", "reset"):
            ok, _, _ = _send_http_camera_cmd(f"{base_url}/v1/camera/zoom_level/{target_level:.2f}", method="PUT")
            hardware_ok = ok
        elif action == "in":
            ok, _, _ = _send_http_camera_cmd(f"{base_url}/cam/1/zoomin", method="GET")
            hardware_ok = ok
        elif action == "out":
            ok, _, _ = _send_http_camera_cmd(f"{base_url}/cam/1/zoomout", method="GET")
            hardware_ok = ok

    if hardware_ok:
        with rt.detector_lock:
            rt.current_detector_config.digital_zoom = 1.0
        return JSONResponse(
            {
                "success": True,
                "mode": "hardware",
                "zoomLevel": target_level,
                "message": f"Zoom óptico da câmera ajustado ({target_level:.2f}×).",
            }
        )

    # 2. Fallback universal: zoom digital centralizado em tempo real no pipeline
    with rt.detector_lock:
        rt.current_detector_config.digital_zoom = target_level

    return JSONResponse(
        {
            "success": True,
            "mode": "digital",
            "zoomLevel": target_level,
            "message": f"Zoom digital ajustado para {target_level:.2f}×.",
        }
    )

