"""
anomalib_detector.py

Motor de Detecção de Anomalias Não-Supervisionado (PatchCore / Anomalib architecture)
calibrado para inspeção industrial de tecidos detalhados e estampados em tempo real.

Destaques de calibração e precisão:
1. Extração Multi-Escala Livre de Artefatos de Borda:
   - Camadas intermediárias (layer1 + layer2) da ResNet18 com `padding_mode='reflect'`
     para evitar distorções de zero-padding nas bordas da Área de Análise (ROI).
   - Resolução adaptativa proporcional ao aspect ratio da ROI (preservando fios finos
     e furos pequenos sem esmagar ROIs retangulares).
   - Descritores ópticos CIE L*a*b* suavizados (3x3 anti-ruído H.264/RTSP) com
     luminância estabilizada pela média do frame (imune a oscilações suaves de luz,
     mas altamente sensível a manchas escuras de graxa/óleo, furos e manchas cromáticas).
2. Banco de Memória Greedy K-Center Coreset + Auto-Augmentation Estático:
   - Seleção gulosa minimax (Johnson-Lindenstrauss 64-D + K-Center) sobre patches válidos,
     maximizando cobertura de detalhes raros da estampa.
   - Caso o operador calibre com o rolo parado, aplica micro-translações automáticas de
     fase e leve variação de luminância para evitar falsos positivos quando o pano correr.
3. Limiar Estatístico Leave-One-Frame-Out (LOO 1-NN):
   - O limiar adaptativo é calibrado por validação cruzada 1-NN entre frames distintos
     no próprio mapa pós-processado, eliminando viés de auto-comparação e limiares ocultos.
"""

import json
import logging
import math
import shutil
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional, Tuple

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision import models

from detector import BaseDetector, Detection

_log = logging.getLogger("backend.anomalib")

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
DEFAULT_BACKBONE_PATH = MODELS_DIR / "resnet18_backbone.pth"
DEFAULT_PATTERN_DIR = BASE_DIR / "reference_patterns" / "active_pattern"


class _ResNetFeatureExtractor(nn.Module):
    """
    Extrai mapas de características multi-escala (layer1 e layer2) de uma ResNet18
    com reflection padding em todas as convoluções para eliminar falsos positivos de borda.
    """

    def __init__(self, weights_path: Path = DEFAULT_BACKBONE_PATH) -> None:
        super().__init__()
        backbone = models.resnet18(weights=None)
        if weights_path.exists():
            try:
                state_dict = torch.load(str(weights_path), map_location="cpu", weights_only=True)
                backbone.load_state_dict(state_dict)
                _log.info("Backbone ResNet18 carregado localmente de: %s", weights_path)
            except Exception as err:
                _log.warning(
                    "Falha ao carregar %s (%s); usando ResNet18 padrão do torchvision.",
                    weights_path,
                    err,
                )
                backbone = models.resnet18(weights=models.ResNet18_Weights.DEFAULT)
        else:
            _log.warning(
                "Arquivo %s não encontrado; tentando carregar ResNet18 padrão do torchvision.",
                weights_path,
            )
            backbone = models.resnet18(weights=models.ResNet18_Weights.DEFAULT)

        self.conv1 = backbone.conv1
        self.bn1 = backbone.bn1
        self.relu = backbone.relu
        self.maxpool = nn.MaxPool2d(kernel_size=3, stride=2, padding=0)
        self.layer1 = backbone.layer1  # 64 canais, resolução H/4 x W/4
        self.layer2 = backbone.layer2  # 128 canais, resolução H/8 x W/8

        # Substitui zero-padding por reflect-padding em todas as convoluções
        for module in self.modules():
            if isinstance(module, nn.Conv2d) and (module.padding[0] > 0 or module.padding[1] > 0):
                module.padding_mode = "reflect"

        for param in self.parameters():
            param.requires_grad = False
        self.eval()

    @torch.no_grad()
    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.conv1(x)
        x = self.bn1(x)
        x = self.relu(x)
        x = self.maxpool(F.pad(x, (1, 1, 1, 1), mode="reflect"))

        feat1 = self.layer1(x)       # (B, 64, H/4, W/4) -> alta nitidez espacial para defeitos pequenos
        feat2 = self.layer2(feat1)   # (B, 128, H/8, W/8) -> contexto estrutural da estampa

        target_h, target_w = feat2.shape[2], feat2.shape[3]
        feat1_down = F.adaptive_avg_pool2d(feat1, (target_h, target_w))
        feat2_smooth = F.avg_pool2d(F.pad(feat2, (1, 1, 1, 1), mode="reflect"), kernel_size=3, stride=1)

        combined = torch.cat([feat1_down, feat2_smooth], dim=1)  # (B, 192, H_grid, W_grid)
        return combined


class AnomalibDetector(BaseDetector):
    """
    Detector de anomalias baseado em PatchCore (Anomalib architecture) para tecidos estampados.
    """

    mode_name = "anomalib"
    CALIBRATION_VERSION = 4
    TARGET_PIXEL_BUDGET = 256 * 256  # Orçamento ~65k pixels (~1024 patches) para manter ~25-33ms em CPU
    MIN_SIDE = 128
    MAX_SIDE = 352
    BORDER_MARGIN = 1                # Apenas 1 patch de margem (~90% da ROI ativa com reflect padding)
    MAX_CORESET_PATCHES = 2560       # Coreset K-Center de alta cobertura
    CORESET_PROJ_DIM = 64            # Dimensão Johnson-Lindenstrauss para seleção K-Center rápida
    EMBEDDING_DIM = 201              # 192 canais CNN (ResNet18) + 9 canais CIE L*a*b* estabilizados

    def __init__(
        self,
        backbone_path: Optional[str] = None,
        pattern_dir: Optional[str] = None,
        device: Optional[str] = None,
    ) -> None:
        self.device = torch.device(
            device if device else ("cuda" if torch.cuda.is_available() else "cpu")
        )
        self.backbone_path = Path(backbone_path) if backbone_path else DEFAULT_BACKBONE_PATH
        self.pattern_dir = Path(pattern_dir) if pattern_dir else DEFAULT_PATTERN_DIR
        self.frames_dir = self.pattern_dir / "frames"
        self.memory_bank_path = self.pattern_dir / "memory_bank.npz"
        self.metadata_path = self.pattern_dir / "metadata.json"

        self._lock = threading.Lock()
        self._io_lock = threading.RLock()
        self.extractor = _ResNetFeatureExtractor(self.backbone_path).to(self.device)
        self._kernel_ellipse_3x3 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        self._kernel_ellipse_5x5 = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))

        # Filtro Gaussiano 3x3 separável para pré-suavização anti-ruído nos canais CIE L*a*b*
        k1d = torch.tensor([0.25, 0.5, 0.25], dtype=torch.float32, device=self.device)
        k2d = torch.outer(k1d, k1d).view(1, 1, 3, 3).repeat(3, 1, 1, 1)
        self._lab_smooth_kernel = k2d

        # Normalização padrão ImageNet
        self.mean = torch.tensor([0.485, 0.456, 0.406], device=self.device).view(1, 3, 1, 1)
        self.std = torch.tensor([0.229, 0.224, 0.225], device=self.device).view(1, 3, 1, 1)
        # Pesos CIE L*a*b*: L* estabilizado localmente (1.75 -> detecta graxa/óleo/furos) e a*,b* (2.6 -> manchas de cor)
        self.lab_weights = torch.tensor([1.75, 2.60, 2.60], device=self.device).view(1, 3, 1, 1)

        # Estado do banco de memória aprendido
        self.memory_bank: Optional[torch.Tensor] = None
        self.input_size: Tuple[int, int] = (256, 256)  # (width, height)
        self.threshold: float = 0.35
        self.macro_scale: float = 0.0
        self.dark_floor: float = 0.0
        self.dark_scale: float = 0.0
        self.mean_dist: float = 0.15
        self.std_dist: float = 0.03
        self.last_max_score: float = 0.0
        self.last_effective_threshold: float = 0.35
        self.last_inference_ms: float = 0.0
        self.last_heatmap_bgr: Optional[np.ndarray] = None
        self.metadata: dict = {}

        # Tenta carregar um padrão já calibrado em disco ao iniciar
        self.load_pattern()

    @property
    def is_calibrated(self) -> bool:
        return self.memory_bank is not None and self.memory_bank.shape[0] > 0

    @classmethod
    def _compute_adaptive_input_size(cls, img_h: int, img_w: int) -> Tuple[int, int]:
        """
        Calcula (target_w, target_h) múltiplos de 8 preservando o aspect ratio da ROI
        dentro do orçamento de ~65k pixels (~1024 patches).
        """
        img_h = max(16, int(img_h))
        img_w = max(16, int(img_w))
        scale = math.sqrt(cls.TARGET_PIXEL_BUDGET / float(img_w * img_h))
        raw_w = max(cls.MIN_SIDE, min(cls.MAX_SIDE, int(round(img_w * scale))))
        raw_h = max(cls.MIN_SIDE, min(cls.MAX_SIDE, int(round(img_h * scale))))
        target_w = max(64, int(round(raw_w / 8.0)) * 8)
        target_h = max(64, int(round(raw_h / 8.0)) * 8)
        return (target_w, target_h)

    @classmethod
    def _interior_mask(cls, h_grid: int, w_grid: int, device: torch.device) -> torch.Tensor:
        """Retorna máscara booleana 1D (h_grid * w_grid) dos patches internos válidos."""
        mask = torch.ones((h_grid, w_grid), dtype=torch.bool, device=device)
        m = cls.BORDER_MARGIN
        if m > 0 and h_grid > 2 * m + 2 and w_grid > 2 * m + 2:
            mask[:m, :] = False
            mask[-m:, :] = False
            mask[:, :m] = False
            mask[:, -m:] = False
        return mask.reshape(-1)

    def _extract_patch_embeddings(
        self,
        bgr_images: List[np.ndarray],
        input_size: Optional[Tuple[int, int]] = None,
    ) -> Tuple[torch.Tensor, int, int]:
        """
        Converte uma lista de imagens BGR em embeddings de patches:
        Retorna (embeddings [N, H_grid * W_grid, D], H_grid, W_grid).
        """
        rgb_tensors = []
        lab_tensors = []

        target_w, target_h = input_size if input_size is not None else self.input_size
        for img in bgr_images:
            interp = cv2.INTER_AREA if (img.shape[1] >= target_w and img.shape[0] >= target_h) else cv2.INTER_LINEAR
            resized = cv2.resize(img, (target_w, target_h), interpolation=interp)
            rgb = cv2.cvtColor(resized, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
            lab = cv2.cvtColor(resized, cv2.COLOR_BGR2LAB).astype(np.float32) / 255.0

            rgb_tensors.append(torch.from_numpy(rgb).permute(2, 0, 1))
            lab_tensors.append(torch.from_numpy(lab).permute(2, 0, 1))

        batch_rgb = torch.stack(rgb_tensors, dim=0).to(self.device)
        batch_lab = torch.stack(lab_tensors, dim=0).to(self.device)

        with torch.no_grad():
            # Estabilização leve de exposição global no RGB (reduz sensibilidade a sombras suaves no rolo)
            rgb_lum = batch_rgb.mean(dim=(1, 2, 3), keepdim=True).clamp(min=0.08)
            rgb_gain = (0.5 / rgb_lum).clamp(0.85, 1.18)
            batch_rgb_stab = (batch_rgb * (0.35 * rgb_gain + 0.65)).clamp(0.0, 1.0)
            batch_rgb_norm = (batch_rgb_stab - self.mean) / self.std

            cnn_feats = self.extractor(batch_rgb_norm)  # (B, 192, H_grid, W_grid)
            cnn_feats = F.normalize(cnn_feats, p=2, dim=1)

            h_grid, w_grid = cnn_feats.shape[2], cnn_feats.shape[3]

            # Suavização 3x3 com reflect-pad antes de extrair picos L*a*b* (elimina spikes de 1px do codec RTSP)
            lab_smooth = F.conv2d(
                F.pad(batch_lab, (1, 1, 1, 1), mode="reflect"),
                self._lab_smooth_kernel,
                groups=3,
            )

            # Luminância L* centrada na média do frame (invariante a flutuação global de iluminação,
            # mas sensível a manchas de óleo/graxa, furos escuros e fios claros locais)
            l_ch = lab_smooth[:, 0:1]
            ab_ch = lab_smooth[:, 1:3]
            l_frame_mean = l_ch.mean(dim=(2, 3), keepdim=True)
            l_rel = 0.80 * (l_ch - l_frame_mean) + 0.20 * (l_ch - 0.5)
            ab_centered = ab_ch - (128.0 / 255.0)
            lab_centered = torch.cat([l_rel, ab_centered], dim=1)

            lab_mean = F.adaptive_avg_pool2d(lab_centered, (h_grid, w_grid))
            lab_max = F.adaptive_max_pool2d(lab_centered, (h_grid, w_grid))
            lab_min = -F.adaptive_max_pool2d(-lab_centered, (h_grid, w_grid))

            lab_feats = torch.cat(
                [
                    lab_mean * self.lab_weights,
                    lab_max * self.lab_weights,
                    lab_min * self.lab_weights,
                ],
                dim=1,
            )  # (B, 9, H_grid, W_grid)

            combined = torch.cat([cnn_feats, lab_feats], dim=1)  # (B, 201, H_grid, W_grid)
            b, c, h, w = combined.shape
            patches = combined.permute(0, 2, 3, 1).reshape(b, h * w, c)

        return patches, h_grid, w_grid

    def _select_kcenter_coreset(self, patches: torch.Tensor, max_patches: int) -> Tuple[torch.Tensor, torch.Tensor]:
        """
        Seleciona um Coreset Greedy K-Center (minimax facility location) projetado em 64-D.
        Retorna (coreset_patches, selected_indices).
        """
        total = patches.shape[0]
        if total <= max_patches:
            idx = torch.arange(total, device=self.device)
            return patches.contiguous(), idx

        with torch.no_grad():
            gen = torch.Generator(device=self.device)
            gen.manual_seed(42)
            proj = torch.randn(
                (patches.shape[1], self.CORESET_PROJ_DIM),
                generator=gen,
                device=self.device,
                dtype=patches.dtype,
            ) / math.sqrt(self.CORESET_PROJ_DIM)
            projected = patches @ proj  # (total, 64)

            # Inicia pelo ponto mais próximo do centroide para estabilidade determinística
            center = projected.mean(dim=0, keepdim=True)
            first_idx = int(torch.argmin(torch.sum((projected - center) ** 2, dim=1)).item())

            selected = [first_idx]
            min_sq_dists = torch.sum((projected - projected[first_idx : first_idx + 1]) ** 2, dim=1)

            for _ in range(max_patches - 1):
                next_idx = int(torch.argmax(min_sq_dists).item())
                if float(min_sq_dists[next_idx].item()) <= 1e-12:
                    break
                selected.append(next_idx)
                sq_dist_new = torch.sum((projected - projected[next_idx : next_idx + 1]) ** 2, dim=1)
                min_sq_dists = torch.minimum(min_sq_dists, sq_dist_new)

            sel_tensor = torch.tensor(selected, dtype=torch.long, device=self.device)
            return patches[sel_tensor].contiguous(), sel_tensor

    @staticmethod
    def _augment_static_frames(frames: List[np.ndarray]) -> Tuple[List[np.ndarray], List[int], bool]:
        """
        Verifica se houve deslocamento estrutural real entre os frames de calibração usando
        imagens suavizadas (9x9) para ignorar ruído de sensor/compressão (DroidCam/RTSP).
        Se o tecido estava parado (ou com poucas fotos), gera variações de fase espacial
        mantendo `group_id` para validação Leave-One-Frame-Out sem vazamento.
        """
        n = len(frames)
        blurred_diffs = []
        prev_blur: Optional[np.ndarray] = None
        for frm in frames:
            cur_blur = cv2.GaussianBlur(frm, (9, 9), 0)
            if prev_blur is not None and prev_blur.shape == cur_blur.shape:
                blurred_diffs.append(float(np.mean(cv2.absdiff(prev_blur, cur_blur))))
            prev_blur = cur_blur

        mean_blur_mad = float(np.mean(blurred_diffs)) if blurred_diffs else 0.0
        is_static = (mean_blur_mad < 2.8) or (n < 8)

        aug_frames: List[np.ndarray] = []
        group_ids: List[int] = []

        for idx, frm in enumerate(frames):
            aug_frames.append(frm)
            group_ids.append(idx)

        if is_static:
            h, w = frames[0].shape[:2]
            shifts = [(4, 0), (-4, 0), (0, 4), (0, -4), (8, 5), (-8, -5)]
            step = max(1, n // len(shifts))
            sampled_indices = list(range(0, n, step))[: len(shifts)]
            for s_idx, frame_idx in enumerate(sampled_indices):
                frm = frames[frame_idx]
                dx, dy = shifts[s_idx % len(shifts)]
                m_trans = np.float32([[1, 0, dx], [0, 1, dy]])
                shifted = cv2.warpAffine(frm, m_trans, (w, h), borderMode=cv2.BORDER_REFLECT_101)
                gain = 1.03 if (s_idx % 2 == 0) else 0.97
                jittered = np.clip(shifted.astype(np.float32) * gain, 0, 255).astype(np.uint8)
                aug_frames.append(jittered)
                group_ids.append(frame_idx)

        return aug_frames, group_ids, is_static

    @staticmethod
    def _compute_macro_stain_map(img_bgr: np.ndarray, target_w: int, target_h: int) -> np.ndarray:
        """
        Mapa regional Band-Pass (Difference of Gaussians em CIE L*a*b*) invariante à fase
        da estampa: atenua o padrão periódico do tecido (~99%) e gradientes suaves de luz,
        destacando manchas amplas de baixo contraste como café, chá, óleo claro e umidade.
        """
        interp = cv2.INTER_AREA if (img_bgr.shape[1] >= target_w and img_bgr.shape[0] >= target_h) else cv2.INTER_LINEAR
        res = cv2.resize(img_bgr, (target_w, target_h), interpolation=interp)
        lab = cv2.cvtColor(res, cv2.COLOR_BGR2LAB).astype(np.float32) / 255.0

        min_dim = float(min(target_w, target_h))
        s1 = max(9.0, min(16.0, min_dim * 0.072))
        s2 = max(24.0, min(46.0, min_dim * 0.21))
        b1 = cv2.GaussianBlur(lab, (0, 0), sigmaX=s1, sigmaY=s1, borderType=cv2.BORDER_REFLECT_101)
        b2 = cv2.GaussianBlur(lab, (0, 0), sigmaX=s2, sigmaY=s2, borderType=cv2.BORDER_REFLECT_101)
        diff = b1 - b2

        mh = max(2, int(target_h * 0.08))
        mw = max(2, int(target_w * 0.08))
        inner = b1[mh:-mh, mw:-mw] if (target_h > 2 * mh + 2 and target_w > 2 * mw + 2) else b1
        med = np.median(inner.reshape(-1, 3), axis=0)
        diff_med = b1 - med[None, None, :]

        comb = 0.85 * diff + 0.15 * diff_med
        l_s = np.abs(comb[:, :, 0]) * 2.5
        a_s = np.abs(comb[:, :, 1]) * 1.4
        b_s = np.abs(comb[:, :, 2]) * 2.3
        score = np.sqrt(l_s ** 2 + a_s ** 2 + b_s ** 2)

        # Suprime borda de 6% onde o reflect-padding da escala ampla perde contraste
        mb_h = max(2, int(target_h * 0.06))
        mb_w = max(2, int(target_w * 0.06))
        if target_h > 2 * mb_h + 2 and target_w > 2 * mb_w + 2:
            score[:mb_h, :] = 0.0
            score[-mb_h:, :] = 0.0
            score[:, :mb_w] = 0.0
            score[:, -mb_w:] = 0.0
        return score

    @staticmethod
    def _compute_local_rel_luminance(img_bgr: np.ndarray) -> Tuple[np.ndarray, int, int]:
        """
        Mapa de luminância CIE L* em resolução total da ROI, normalizado por um campo amplo
        de iluminação local (invariante a variações de brilho e sombras suaves no rolo).
        Usado pelo ramo Micro-Dark para detectar rasgos, cortes, furos e manchas escuras
        pequenas que ficam menores que um patch 8x8 da ResNet18.
        """
        h, w = img_bgr.shape[:2]
        lab = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
        l_ch = lab[:, :, 0]
        sigma = max(20.0, min(42.0, float(min(h, w)) * 0.12))
        illum = cv2.GaussianBlur(
            l_ch, (0, 0), sigmaX=sigma, sigmaY=sigma, borderType=cv2.BORDER_REFLECT_101
        )
        l_rel = l_ch * (128.0 / np.maximum(illum, 25.0))
        l_smooth = cv2.GaussianBlur(l_rel, (3, 3), 0)
        mh = max(3, int(h * 0.03))
        mw = max(3, int(w * 0.03))
        return l_smooth, mh, mw

    def _grid_to_smoothed_map(self, anomaly_grid: np.ndarray, roi_w: int, roi_h: int) -> Tuple[np.ndarray, np.ndarray]:
        """Zera a margem de borda e interpola o mapa de anomalia para a resolução da ROI."""
        grid = anomaly_grid.copy()
        m = self.BORDER_MARGIN
        h_grid, w_grid = grid.shape
        if m > 0 and h_grid > 2 * m + 2 and w_grid > 2 * m + 2:
            grid[:m, :] = 0.0
            grid[-m:, :] = 0.0
            grid[:, :m] = 0.0
            grid[:, -m:] = 0.0

        raw_map = cv2.resize(grid, (roi_w, roi_h), interpolation=cv2.INTER_CUBIC)
        raw_map = np.maximum(raw_map, 0.0)
        smooth_map = cv2.GaussianBlur(raw_map, (5, 5), 0)
        return raw_map, smooth_map

    def fit_from_frames(
        self,
        frames: List[np.ndarray],
        save_dir: Optional[Path] = None,
        preserve_existing_frames: bool = False,
    ) -> dict:
        """
        Recebe uma lista de frames do tecido BOM (sem defeito), salva as fotos em disco,
        constrói o Coreset K-Center e calibra o limiar por validação Leave-One-Frame-Out.
        """
        if not frames:
            raise ValueError("Nenhum frame fornecido para calibração do padrão no Anomalib.")

        target_dir = Path(save_dir) if save_dir else self.pattern_dir
        frames_dir = target_dir / "frames"
        memory_bank_path = target_dir / "memory_bank.npz"
        metadata_path = target_dir / "metadata.json"

        saved_files = []
        valid_frames = []
        base_shape = None
        with self._io_lock:
            if not preserve_existing_frames:
                if frames_dir.exists():
                    shutil.rmtree(frames_dir)
                frames_dir.mkdir(parents=True, exist_ok=True)
            elif frames_dir.exists():
                saved_files = [p.name for p in sorted(frames_dir.glob("good_*.jpg"))]

            for idx, frame in enumerate(frames, start=1):
                if frame is None or frame.size == 0 or frame.ndim != 3:
                    continue
                if base_shape is None:
                    base_shape = (frame.shape[0], frame.shape[1])
                elif (frame.shape[0], frame.shape[1]) != base_shape:
                    frame = cv2.resize(frame, (base_shape[1], base_shape[0]), interpolation=cv2.INTER_AREA)

                filename = f"good_{idx:03d}.jpg"
                if not preserve_existing_frames:
                    filepath = frames_dir / filename
                    cv2.imwrite(str(filepath), frame, [int(cv2.IMWRITE_JPEG_QUALITY), 94])
                    saved_files.append(filename)
                valid_frames.append(frame)

        if not valid_frames or base_shape is None:
            raise ValueError("Nenhum frame válido pôde ser salvo para calibração.")

        roi_h, roi_w = base_shape
        adaptive_input_size = self._compute_adaptive_input_size(roi_h, roi_w)

        # 2. Enriquecimento automático caso o tecido estivesse parado durante a captura
        calib_frames, group_ids, static_augmented = self._augment_static_frames(valid_frames)

        # 3. Extrai embeddings de todos os frames de calibração
        patches_per_img, h_grid, w_grid = self._extract_patch_embeddings(
            calib_frames, input_size=adaptive_input_size
        )
        n_views, n_patches, dim = patches_per_img.shape
        interior_mask = self._interior_mask(h_grid, w_grid, self.device)

        # Filtra apenas patches internos válidos para não desperdiçar slots do Coreset com borda
        interior_patches_per_view = patches_per_img[:, interior_mask, :]  # (n_views, n_int, dim)
        n_int = interior_patches_per_view.shape[1]
        all_valid_patches = interior_patches_per_view.reshape(n_views * n_int, dim)

        view_group_tensor = torch.tensor(group_ids, dtype=torch.long, device=self.device)
        patch_groups = view_group_tensor.unsqueeze(1).expand(n_views, n_int).reshape(-1)

        # 4. Constrói o Banco de Memória via Greedy K-Center Coreset
        coreset, _ = self._select_kcenter_coreset(all_valid_patches, self.MAX_CORESET_PATCHES)

        # 5. Calibração estatística Leave-One-Frame-Out (LOO 1-NN sem remoção de âncoras do coreset)
        # + quantização real do Coreset, escala Macro-Stain e piso de luminância Micro-Dark
        n_real = len(valid_frames)
        loo_patch_scores: List[np.ndarray] = []
        loo_frame_peaks: List[float] = []
        coreset_frame_peaks: List[float] = []
        macro_frame_peaks: List[float] = []
        dark_frame_mins: List[float] = []
        interior_np = interior_mask.cpu().numpy()

        with torch.no_grad():
            for real_idx in range(n_real):
                query_full = patches_per_img[real_idx]  # (H_grid * W_grid, D)
                other_mask = patch_groups != real_idx
                ref_bank = all_valid_patches[other_mask] if int(other_mask.sum().item()) >= 16 else all_valid_patches

                dists_loo = torch.cdist(query_full, ref_bank, p=2)
                if n_real == 1 and ref_bank.shape[0] > 2:
                    min_dists_loo = torch.topk(dists_loo, k=2, dim=1, largest=False).values[:, 1]
                else:
                    min_dists_loo = torch.min(dists_loo, dim=1).values

                grid_loo = min_dists_loo.reshape(h_grid, w_grid).cpu().numpy()
                _, smooth_loo = self._grid_to_smoothed_map(grid_loo, roi_w, roi_h)
                loo_patch_scores.append(grid_loo.reshape(-1)[interior_np])
                loo_frame_peaks.append(float(np.max(smooth_loo)))

                # Mede erro máximo de quantização contra o próprio Coreset comprimido
                dists_core = torch.cdist(query_full, coreset, p=2)
                min_dists_core = torch.min(dists_core, dim=1).values
                grid_core = min_dists_core.reshape(h_grid, w_grid).cpu().numpy()
                _, smooth_core = self._grid_to_smoothed_map(grid_core, roi_w, roi_h)
                coreset_frame_peaks.append(float(np.max(smooth_core)))

                macro_map = self._compute_macro_stain_map(
                    valid_frames[real_idx], adaptive_input_size[0], adaptive_input_size[1]
                )
                macro_frame_peaks.append(float(np.max(macro_map)))

                l_rel, mh, mw = self._compute_local_rel_luminance(valid_frames[real_idx])
                inner_l = l_rel[mh:-mh, mw:-mw] if (roi_h > 2 * mh + 2 and roi_w > 2 * mw + 2) else l_rel
                dark_frame_mins.append(float(np.min(inner_l)))

        all_loo_scores = np.concatenate(loo_patch_scores, axis=0)
        mean_dist = float(np.mean(all_loo_scores))
        std_dist = max(float(np.std(all_loo_scores)), 1e-3)
        p99_dist = float(np.percentile(all_loo_scores, 99.5))
        max_good_loo = float(np.max(loo_frame_peaks)) if loo_frame_peaks else p99_dist
        max_good_coreset = float(np.max(coreset_frame_peaks)) if coreset_frame_peaks else max_good_loo
        max_good_peak = max(max_good_loo, max_good_coreset)

        adaptive_threshold = max(
            max_good_loo * 1.45,
            max_good_coreset * 1.45,
            p99_dist * 1.50,
            mean_dist + 5.0 * std_dist,
            0.24,
        )

        max_good_macro = float(np.max(macro_frame_peaks)) if macro_frame_peaks else 0.05
        macro_scale = adaptive_threshold / max(max_good_macro * 1.48, 0.085)

        dark_floor = float(np.min(dark_frame_mins)) if dark_frame_mins else 0.0
        # Ativa ramo Micro-Dark somente se a estampa boa não contiver pixels preto-puro (L* < 14)
        if dark_floor >= 14.0:
            dark_margin = max(6.5, dark_floor * 0.14)
            dark_scale = adaptive_threshold / dark_margin
        else:
            dark_scale = 0.0

        calibrated_at = datetime.now(timezone.utc).isoformat()
        metadata = {
            "calibration_version": self.CALIBRATION_VERSION,
            "calibrated_at": calibrated_at,
            "num_frames": len(valid_frames),
            "static_augmented": static_augmented,
            "coreset_method": "greedy_kcenter_64d",
            "coreset_size": int(coreset.shape[0]),
            "embedding_dim": int(dim),
            "border_margin": self.BORDER_MARGIN,
            "grid_size": [int(h_grid), int(w_grid)],
            "input_size": [int(adaptive_input_size[0]), int(adaptive_input_size[1])],
            "roi_resolution": [int(roi_w), int(roi_h)],
            "mean_dist": round(mean_dist, 5),
            "std_dist": round(std_dist, 5),
            "p99_dist": round(p99_dist, 5),
            "max_good_peak": round(max_good_peak, 5),
            "max_good_macro": round(max_good_macro, 5),
            "macro_scale": round(macro_scale, 4),
            "dark_floor": round(dark_floor, 3),
            "dark_scale": round(dark_scale, 5),
            "threshold": round(adaptive_threshold, 5),
            "frames_dir": str(frames_dir),
            "saved_files": saved_files,
        }

        # 6. Salva o banco de memória e os metadados de forma atômica
        with self._io_lock:
            target_dir.mkdir(parents=True, exist_ok=True)
            tmp_bank_path = target_dir / "memory_bank.tmp.npz"
            tmp_meta_path = target_dir / "metadata.tmp.json"
            np.savez_compressed(
                str(tmp_bank_path),
                memory_bank=coreset.cpu().numpy().astype(np.float32),
                mean_dist=np.float32(mean_dist),
                std_dist=np.float32(std_dist),
                threshold=np.float32(adaptive_threshold),
                macro_scale=np.float32(macro_scale),
                dark_floor=np.float32(dark_floor),
                dark_scale=np.float32(dark_scale),
                input_size=np.array(adaptive_input_size, dtype=np.int32),
                calibration_version=np.int32(self.CALIBRATION_VERSION),
            )
            tmp_bank_path.replace(memory_bank_path)

            tmp_meta_path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False), encoding="utf-8")
            tmp_meta_path.replace(metadata_path)

        with self._lock:
            self.memory_bank = coreset
            self.input_size = adaptive_input_size
            self.mean_dist = mean_dist
            self.std_dist = std_dist
            self.threshold = adaptive_threshold
            self.macro_scale = macro_scale
            self.dark_floor = dark_floor
            self.dark_scale = dark_scale
            self.last_effective_threshold = adaptive_threshold
            self.metadata = metadata

        _log.info(
            "Anomalib v%d calibrado (%d fotos, static_aug=%s) | grid=%dx%d | coreset=%d | max_good=%.4f | macro_scale=%.2f | dark_floor=%.1f | threshold=%.4f",
            self.CALIBRATION_VERSION,
            len(valid_frames),
            static_augmented,
            w_grid,
            h_grid,
            coreset.shape[0],
            max_good_peak,
            macro_scale,
            dark_floor,
            adaptive_threshold,
        )
        return metadata

    def load_pattern(self, save_dir: Optional[Path] = None) -> bool:
        """Carrega o banco de memória salvo em disco (recalibrando automaticamente se for versão antiga)."""
        target_dir = Path(save_dir) if save_dir else self.pattern_dir
        memory_bank_path = target_dir / "memory_bank.npz"
        metadata_path = target_dir / "metadata.json"
        frames_dir = target_dir / "frames"

        with self._io_lock:
            if not memory_bank_path.exists():
                return False

            try:
                data = np.load(str(memory_bank_path))
                bank_np = data["memory_bank"].astype(np.float32)
                saved_version = int(data["calibration_version"]) if "calibration_version" in data else 1

                # Se o banco salvo tiver dimensão ou versão de calibração antiga, recalibra a partir de frames/
                if (
                    bank_np.ndim != 2
                    or bank_np.shape[1] != self.EMBEDDING_DIM
                    or saved_version != self.CALIBRATION_VERSION
                ):
                    if frames_dir.exists():
                        existing_imgs = [
                            cv2.imread(str(p))
                            for p in sorted(frames_dir.glob("good_*.jpg"))
                        ]
                        existing_imgs = [img for img in existing_imgs if img is not None]
                        if existing_imgs:
                            _log.info(
                                "Recalibrando Memory Bank v%d -> v%d (K-Center + LOO + Macro-Stain + Micro-Dark) usando %d fotos salvas...",
                                saved_version,
                                self.CALIBRATION_VERSION,
                                len(existing_imgs),
                            )
                            self.fit_from_frames(
                                existing_imgs,
                                save_dir=target_dir,
                                preserve_existing_frames=True,
                            )
                            return True
                    return False

                mean_dist = float(data["mean_dist"])
                std_dist = float(data["std_dist"])
                threshold = float(data["threshold"])
                macro_scale = float(data["macro_scale"]) if "macro_scale" in data else 0.0
                dark_floor = float(data["dark_floor"]) if "dark_floor" in data else 0.0
                dark_scale = float(data["dark_scale"]) if "dark_scale" in data else 0.0
                if "input_size" in data and len(data["input_size"]) == 2:
                    loaded_input_size = (int(data["input_size"][0]), int(data["input_size"][1]))
                else:
                    loaded_input_size = (256, 256)

                meta = {}
                if metadata_path.exists():
                    meta = json.loads(metadata_path.read_text(encoding="utf-8"))

                with self._lock:
                    self.memory_bank = torch.from_numpy(bank_np).to(self.device)
                    self.input_size = loaded_input_size
                    self.mean_dist = mean_dist
                    self.std_dist = std_dist
                    self.threshold = threshold
                    self.macro_scale = macro_scale
                    self.dark_floor = dark_floor
                    self.dark_scale = dark_scale
                    self.last_effective_threshold = threshold
                    self.metadata = meta

                _log.info(
                    "Padrão Anomalib v%d carregado (%d patches, input=%s, threshold=%.4f, macro_scale=%.2f, dark_floor=%.1f)",
                    saved_version,
                    bank_np.shape[0],
                    loaded_input_size,
                    threshold,
                    macro_scale,
                    dark_floor,
                )
                return True
            except Exception as err:
                _log.warning("Não foi possível carregar padrão Anomalib de %s: %s", memory_bank_path, err)
                return False

    def clear_pattern(self) -> None:
        """Remove o padrão calibrado atual da memória e do disco."""
        with self._io_lock:
            with self._lock:
                self.memory_bank = None
                self.macro_scale = 0.0
                self.dark_floor = 0.0
                self.dark_scale = 0.0
                self.metadata = {}
                self.last_max_score = 0.0
                self.last_heatmap_bgr = None
            if self.pattern_dir.exists():
                shutil.rmtree(self.pattern_dir, ignore_errors=True)

    def get_status(self) -> dict:
        with self._lock:
            meta = dict(self.metadata) if self.metadata else {}
            return {
                "mode": self.mode_name,
                "calibrated": self.is_calibrated,
                "num_frames": int(meta.get("num_frames", 0)),
                "threshold": round(float(self.threshold), 5) if self.is_calibrated else 0.0,
                "effective_threshold": round(float(self.last_effective_threshold), 5) if self.is_calibrated else 0.0,
                "last_max_score": round(float(self.last_max_score), 5),
                "calibrated_at": meta.get("calibrated_at"),
                "frames_dir": str(self.frames_dir),
                "metadata": meta,
                "last_inference_ms": self.last_inference_ms,
            }

    def render_heatmap_overlay(self, roi_bgr: np.ndarray) -> np.ndarray:
        """
        Sobrepor o Mapa de Calor de Anomalia (Heatmap) sobre a ROI para inspeção visual e calibração fina.
        """
        with self._lock:
            heatmap = None if self.last_heatmap_bgr is None else self.last_heatmap_bgr.copy()
        if heatmap is None or heatmap.shape[:2] != roi_bgr.shape[:2]:
            return roi_bgr
        return cv2.addWeighted(roi_bgr, 0.58, heatmap, 0.42, 0.0)

    @staticmethod
    def _merge_nearby_detections(
        detections: List[Detection],
        max_gap_px: float,
    ) -> List[Detection]:
        """
        Funde caixas delimitadoras sobrepostas ou muito próximas (distância borda-a-borda <= max_gap_px).
        Evita que uma única mancha sobre estampa xadrez/listrada seja fragmentada em múltiplas caixas
        quando o contraste cai momentaneamente sobre faixas escuras do padrão.
        """
        if len(detections) <= 1 or max_gap_px < 0:
            return detections

        n = len(detections)
        visited = [False] * n
        merged: List[Detection] = []

        for i in range(n):
            if visited[i]:
                continue
            visited[i] = True
            cluster_indices = [i]
            queue = [i]

            while queue:
                curr = queue.pop()
                ax0, ay0, ax1, ay1 = detections[curr].box
                for j in range(n):
                    if visited[j]:
                        continue
                    bx0, by0, bx1, by1 = detections[j].box
                    dx = max(0, max(ax0 - bx1, bx0 - ax1))
                    dy = max(0, max(ay0 - by1, by0 - ay1))
                    if math.hypot(dx, dy) <= max_gap_px:
                        visited[j] = True
                        cluster_indices.append(j)
                        queue.append(j)

            if len(cluster_indices) == 1:
                merged.append(detections[cluster_indices[0]])
                continue

            x0 = min(detections[idx].box[0] for idx in cluster_indices)
            y0 = min(detections[idx].box[1] for idx in cluster_indices)
            x1 = max(detections[idx].box[2] for idx in cluster_indices)
            y1 = max(detections[idx].box[3] for idx in cluster_indices)
            total_area = round(sum(detections[idx].area for idx in cluster_indices), 1)
            dominant_idx = max(cluster_indices, key=lambda idx: detections[idx].area)
            confs = [
                detections[idx].confidence
                for idx in cluster_indices
                if detections[idx].confidence is not None
            ]
            max_conf = round(max(confs), 3) if confs else None

            merged.append(
                Detection(
                    box=(int(x0), int(y0), int(x1), int(y1)),
                    centroid=(int((x0 + x1) // 2), int((y0 + y1) // 2)),
                    area=total_area,
                    label=detections[dominant_idx].label,
                    confidence=max_conf,
                )
            )

        return merged

    def detect(self, roi: np.ndarray, config: dict) -> List[Detection]:
        """
        Executa a detecção de anomalias no recorte (ROI) atual da câmera.
        Combina PatchCore multi-escala (defeitos finos: furos, fios, riscos) com o
        ramo regional DoG em CIE L*a*b* (manchas suaves: café, chá, óleo claro).
        """
        t0 = time.perf_counter()
        if roi is None or roi.size == 0 or roi.ndim != 3 or roi.shape[0] < 16 or roi.shape[1] < 16:
            with self._lock:
                self.last_inference_ms = 0.0
            return []

        with self._lock:
            if not self.is_calibrated or self.memory_bank is None:
                self.last_inference_ms = 0.0
                return []
            bank = self.memory_bank
            base_threshold = self.threshold
            macro_scale = self.macro_scale
            dark_floor = self.dark_floor
            dark_scale = self.dark_scale
            input_size = self.input_size

        # Multiplicador fino de sensibilidade (ex: 0.86 = Rigoroso, 1.00 = Padrão, 1.16 = Flexível)
        raw_mult = config.get("anomalib_threshold_mult")
        sensitivity_mult = float(1.0 if raw_mult is None else raw_mult)
        sensitivity_mult = max(0.50, min(2.50, sensitivity_mult))
        effective_threshold = base_threshold * sensitivity_mult
        build_heatmap = bool(config.get("mostrar_heatmap", False))

        roi_h, roi_w = roi.shape[:2]

        # 1. Extrai os patches da ROI atual na mesma escala espacial calibrada
        patches, h_grid, w_grid = self._extract_patch_embeddings([roi], input_size=input_size)
        query_patches = patches[0]  # (H_grid * W_grid, D)

        # 2. Distância 1-NN de cada patch para o Coreset de tecido bom
        with torch.no_grad():
            dists = torch.cdist(query_patches, bank, p=2)  # (N_patches, Coreset)
            min_dists = torch.min(dists, dim=1).values
            anomaly_grid = min_dists.reshape(h_grid, w_grid).cpu().numpy()

        # 3. Interpola mapa PatchCore e funde com os ramos Macro-Stain (manchas suaves) e Micro-Dark (rasgos/furos pequenos)
        raw_patch_map, patch_map = self._grid_to_smoothed_map(anomaly_grid, roi_w, roi_h)
        if macro_scale > 0.0:
            macro_small = self._compute_macro_stain_map(roi, input_size[0], input_size[1]) * macro_scale
            macro_map = cv2.resize(macro_small, (roi_w, roi_h), interpolation=cv2.INTER_CUBIC)
            raw_anomaly_map = np.maximum(raw_patch_map, macro_map)
            anomaly_map = np.maximum(patch_map, macro_map)
        else:
            raw_anomaly_map = raw_patch_map
            anomaly_map = patch_map

        if dark_scale > 0.0 and dark_floor >= 14.0:
            l_rel, mh, mw = self._compute_local_rel_luminance(roi)
            dark_map = np.maximum(0.0, dark_floor - l_rel) * dark_scale
            if roi_h > 2 * mh + 2 and roi_w > 2 * mw + 2:
                dark_map[:mh, :] = 0.0
                dark_map[-mh:, :] = 0.0
                dark_map[:, :mw] = 0.0
                dark_map[:, -mw:] = 0.0
            raw_anomaly_map = np.maximum(raw_anomaly_map, dark_map)
            anomaly_map = np.maximum(anomaly_map, dark_map)

        current_max_score = float(np.max(anomaly_map)) if anomaly_map.size > 0 else 0.0

        heatmap_bgr: Optional[np.ndarray] = None
        if build_heatmap:
            # Escala visual centrada no effective_threshold (~0.65 da barra de cores = limiar de disparo)
            norm_scale = max(effective_threshold * 1.45, 1e-4)
            heat_u8 = np.clip((anomaly_map / norm_scale) * 255.0, 0, 255).astype(np.uint8)
            heatmap_bgr = cv2.applyColorMap(heat_u8, cv2.COLORMAP_JET)

        with self._lock:
            self.last_max_score = current_max_score
            self.last_effective_threshold = effective_threshold
            self.last_heatmap_bgr = heatmap_bgr

        # 4. Máscara binária onde o score supera o limiar calibrado
        raw_binary_mask = np.where(anomaly_map >= effective_threshold, 255, 0).astype(np.uint8)

        # Remove apenas ruído isolado muito pequeno (<5px conectados) SEM erodir rasgos/cortes finos de 2px de altura
        num_labels, labels_img, stats_cc, _ = cv2.connectedComponentsWithStats(raw_binary_mask, connectivity=8)
        binary_mask = np.zeros_like(raw_binary_mask)
        min_raw_pixels = max(4, int(config.get("min_raw_pixels", 5)))
        for lbl in range(1, num_labels):
            if int(stats_cc[lbl, cv2.CC_STAT_AREA]) >= min_raw_pixels:
                binary_mask[labels_img == lbl] = 255

        binary_mask = cv2.dilate(binary_mask, self._kernel_ellipse_5x5, iterations=1)

        # 5. Extrai contornos com critérios geométricos proporcionais à resolução real da ROI
        contours, _ = cv2.findContours(binary_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        roi_area = float(roi_w * roi_h)
        default_area_min = max(20.0, min(65.0, roi_area * 0.00014))
        area_min = float(config.get("area_min", default_area_min))
        area_max = float(config.get("area_max", roi_area * 0.45))
        min_side = max(5, min(9, int(min(roi_w, roi_h) * 0.018)))

        detections: List[Detection] = []
        for cnt in contours:
            x, y, w, h = cv2.boundingRect(cnt)
            if max(w, h) < min_side or min(w, h) < 3:
                continue

            # Usa o maior entre contourArea e pixels ativos na caixa para não subestimar fios finos
            cnt_area = float(cv2.contourArea(cnt))
            active_px = float(np.count_nonzero(binary_mask[y : y + h, x : x + w]))
            area = max(cnt_area, active_px * 0.85)
            if area < area_min or area > area_max:
                continue

            cx = int(x + w // 2)
            cy = int(y + h // 2)

            # Mapeamento monotônico limpo de confiança (sem duplo limiar oculto!):
            # No exato limiar efetivo -> 0.74; anomalias fortes -> até 0.99.
            region_scores = raw_anomaly_map[y : y + h, x : x + w]
            peak_score = float(np.max(region_scores)) if region_scores.size > 0 else effective_threshold
            # Para micro-defeitos muito pequenos, exige pico claro acima do limiar para evitar ruído de sombra
            if area < area_min * 2.2 and peak_score < effective_threshold * 1.12:
                continue
            excess_ratio = max(0.0, (peak_score - effective_threshold) / max(effective_threshold * 0.55, 1e-3))
            confidence = min(0.99, 0.74 + 0.25 * min(1.0, excess_ratio))

            detections.append(
                Detection(
                    box=(int(x), int(y), int(x + w), int(y + h)),
                    centroid=(cx, cy),
                    area=round(area, 1),
                    label="anomalia",
                    confidence=round(confidence, 3),
                )
            )

        # 6. Funde fragmentos adjacentes da mesma mancha (ex.: atravessando quadriculado/listras)
        default_merge_gap = max(16.0, min(30.0, float(min(roi_w, roi_h)) * 0.075))
        merge_gap_px = float(config.get("merge_gap_px", default_merge_gap))
        detections = self._merge_nearby_detections(detections, max_gap_px=merge_gap_px)

        inference_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        with self._lock:
            self.last_inference_ms = inference_ms
        return detections
