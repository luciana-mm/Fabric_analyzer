from pathlib import Path
import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, JSONResponse

try:
    import runtime_state as rt
    from schemas import (
        DefectCountResponse,
        DetectorConfig,
        DetectorModePayload,
        DetectorModeResponse,
        ResetCountResponse,
    )
except ImportError:
    import backend.runtime_state as rt
    from backend.schemas import (
        DefectCountResponse,
        DetectorConfig,
        DetectorModePayload,
        DetectorModeResponse,
        ResetCountResponse,
    )

router = APIRouter()
_SAFE_SNAPSHOT_RE = re.compile(r"^[A-Za-z0-9_.-]+\.jpg$")


@router.post(
    "/detector-config",
    response_model=DetectorConfig,
    tags=["Detector"],
    summary="Atualiza a configuração do detector de defeitos",
)
def update_detector_config(config: DetectorConfig) -> JSONResponse:
    with rt.detector_lock:
        fields_set = getattr(config, "model_fields_set", getattr(config, "__fields_set__", set()))
        if "digital_zoom" not in fields_set:
            config.digital_zoom = float(getattr(rt.current_detector_config, "digital_zoom", 1.0) or 1.0)
        rt.current_detector_config = config
        rt.resolve_detector_for_config(bool(config.estampado))
        data = (
            rt.current_detector_config.model_dump()
            if hasattr(rt.current_detector_config, "model_dump")
            else rt.current_detector_config.dict()
        )
    return JSONResponse(data)


@router.get(
    "/detector-config",
    response_model=DetectorConfig,
    tags=["Detector"],
    summary="Obtém a configuração atual do detector de defeitos",
)
def get_detector_config() -> JSONResponse:
    with rt.detector_lock:
        data = (
            rt.current_detector_config.model_dump()
            if hasattr(rt.current_detector_config, "model_dump")
            else rt.current_detector_config.dict()
        )
        return JSONResponse(data)


@router.get(
    "/detector-mode",
    response_model=DetectorModeResponse,
    tags=["Detector"],
    summary="Retorna o modo ativo do detector e disponibilidade de modelos",
)
def get_detector_mode() -> JSONResponse:
    models_dir = Path(rt.__file__).with_name("models")
    with rt.detector_lock:
        mode = rt.current_detector_mode
        estampado = rt.current_detector_config.estampado

    det_status = {}
    if rt.anomalib_detector_instance is not None:
        det_status = rt.anomalib_detector_instance.get_status()
    return JSONResponse(
        {
            "mode": mode,
            "estampado": estampado,
            "backbone_available": (models_dir / "resnet18_backbone.pth").exists(),
            "pattern_status": det_status,
        }
    )


@router.post(
    "/detector-mode",
    response_model=DetectorModeResponse,
    tags=["Detector"],
    summary="Altera o modo ativo do detector ('classic' ou 'anomalib')",
)
def set_detector_mode(payload: DetectorModePayload) -> JSONResponse:
    mode = payload.mode.strip().lower()
    if mode not in ("classic", "anomalib"):
        raise HTTPException(status_code=400, detail="mode deve ser 'classic' ou 'anomalib'")

    with rt.detector_lock:
        rt.current_detector_config.estampado = mode == "anomalib"
        rt.resolve_detector_for_config(rt.current_detector_config.estampado)
        active_mode = rt.current_detector_mode
        estampado = rt.current_detector_config.estampado

    return JSONResponse({"mode": active_mode, "estampado": estampado})


@router.get(
    "/defect-count",
    response_model=DefectCountResponse,
    tags=["Inspeção"],
    summary="Retorna a contagem atual de falhas detectadas, quebra por classe e recortes de evidência",
)
def defect_count() -> JSONResponse:
    count = rt.global_tracker.get_count()
    counts_by_label = rt.global_tracker.get_counts_by_label()
    snapshots = rt.global_tracker.get_snapshots()
    with rt.detector_lock:
        mode = rt.current_detector_mode
        estampado = rt.current_detector_config.estampado

    payload: dict = {
        "count": count,
        "defect_count": count,
        "counts_by_label": counts_by_label,
        "snapshots": snapshots,
        "mode": mode,
        "estampado": estampado,
    }
    if rt.anomalib_detector_instance is not None:
        st = rt.anomalib_detector_instance.get_status()
        payload["calibrated"] = st.get("calibrated", False)
        payload["last_max_score"] = st.get("last_max_score", 0.0)
        payload["effective_threshold"] = st.get("effective_threshold", 0.0)
        payload["last_inference_ms"] = st.get("last_inference_ms", 0.0)
    return JSONResponse(payload)


@router.get(
    "/defect-snapshots",
    tags=["Inspeção"],
    summary="Lista os recortes de evidência capturados na sessão atual",
)
def list_defect_snapshots() -> JSONResponse:
    return JSONResponse(
        {
            "counts_by_label": rt.global_tracker.get_counts_by_label(),
            "snapshots": rt.global_tracker.get_snapshots(),
        }
    )


@router.get(
    "/defect-snapshots/{filename}",
    tags=["Inspeção"],
    summary="Serve a imagem JPEG de um recorte de defeito salvo",
)
def get_defect_snapshot(filename: str) -> FileResponse:
    if not _SAFE_SNAPSHOT_RE.match(filename) or "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Nome de arquivo inválido")

    base_dir = rt.global_tracker.snapshots_dir.resolve()
    target = (base_dir / filename).resolve()
    if target.parent != base_dir or not target.is_file():
        raise HTTPException(status_code=404, detail="Snapshot não encontrado")

    return FileResponse(
        path=str(target),
        media_type="image/jpeg",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@router.post(
    "/reset-count",
    response_model=ResetCountResponse,
    tags=["Inspeção"],
    summary="Zera a contagem de falhas (usar ao iniciar um novo teste/rolo)",
)
def reset_count() -> JSONResponse:
    rt.global_tracker.reset()
    return JSONResponse({"success": True, "count": rt.global_tracker.get_count()})
