import cv2
import numpy as np
import pytest

from detector import BaseDetector, ColorDetector, Detection, DefectTracker
from anomalib_detector import AnomalibDetector


class TestColorDetector:
    def test_detector_initialization(self):
        detector = ColorDetector(limiar_cor_ab=9.0, area_min_pequena=15)
        assert detector.mode_name == "classic"
        assert detector.limiar_cor_ab == 9.0
        assert detector.area_min_pequena == 15
        assert isinstance(detector, BaseDetector)

    def test_clean_frame_yields_zero_defects(self, synthetic_clean_frame: np.ndarray):
        lab = cv2.cvtColor(synthetic_clean_frame, cv2.COLOR_BGR2LAB)
        ref_a = int(np.mean(lab[:, :, 1]))
        ref_b = int(np.mean(lab[:, :, 2]))

        detector = ColorDetector(
            limiar_cor_ab=12.0,
            area_min_pequena=30,
        )
        config = {
            "ref_a": ref_a,
            "ref_b": ref_b,
            "limiar_cor_ab": 12.0,
            "area_min_pequena": 30,
        }

        detections = detector.detect(synthetic_clean_frame, config)
        assert len(detections) == 0
        assert detector.last_inference_ms >= 0.0

    def test_defective_frame_detects_defect(
        self, synthetic_clean_frame: np.ndarray, synthetic_defective_frame: np.ndarray
    ):
        lab = cv2.cvtColor(synthetic_clean_frame, cv2.COLOR_BGR2LAB)
        ref_a = int(np.mean(lab[:, :, 1]))
        ref_b = int(np.mean(lab[:, :, 2]))

        detector = ColorDetector(limiar_cor_ab=10.0, area_min_pequena=20)
        config = {
            "ref_a": ref_a,
            "ref_b": ref_b,
            "limiar_cor_ab": 10.0,
            "area_min_pequena": 20,
            "distancia_max_fusao": 40,
        }

        detections = detector.detect(synthetic_defective_frame, config)
        assert len(detections) >= 1

        # Verifica se o defeito detectado está próximo ao centro (320, 240)
        found_near_center = False
        for det in detections:
            cx, cy = det.centroid
            if abs(cx - 320) < 60 and abs(cy - 240) < 60:
                found_near_center = True
                assert det.area > 20
                assert det.label in ("mancha", "tonalidade", "furo", "fio_puxado")
                assert det.confidence is not None and 0.5 <= det.confidence <= 1.0
                break
        assert found_near_center, "O defeito injetado no centro não foi localizado pelo detector."

    def test_multi_color_palette(self, synthetic_clean_frame: np.ndarray):
        lab = cv2.cvtColor(synthetic_clean_frame, cv2.COLOR_BGR2LAB)
        ref_a = int(np.mean(lab[:, :, 1]))
        ref_b = int(np.mean(lab[:, :, 2]))

        detector = ColorDetector(limiar_cor_ab=12.0)
        config = {
            "paleta": [[ref_a, ref_b], [ref_a + 25, ref_b - 25]],
            "limiar_cor_ab": 12.0,
        }

        detections = detector.detect(synthetic_clean_frame, config)
        assert len(detections) == 0

    def test_status_reporting(self):
        detector = ColorDetector()
        status = detector.get_status()
        assert status["mode"] == "classic"
        assert status["calibrated"] is True
        assert "last_inference_ms" in status


class TestAnomalibDetector:
    @staticmethod
    def _make_gingham_frame(w: int = 320, h: int = 200, dx: int = 0, dy: int = 0) -> np.ndarray:
        """Gera uma estampa xadrez vichy sintética realista para testes determinísticos."""
        xs = (np.arange(w) + dx) // 20
        ys = (np.arange(h) + dy) // 20
        gx = (xs % 2 == 0)[None, :]
        gy = (ys % 2 == 0)[:, None]
        img = np.zeros((h, w, 3), dtype=np.uint8)
        # Quadrado branco
        img[gx & gy] = (235, 238, 240)
        # Quadrado vermelho saturado
        img[(~gx) & (~gy)] = (55, 60, 195)
        # Quadrados intermediários rosados
        img[gx ^ gy] = (140, 145, 218)
        return cv2.GaussianBlur(img, (3, 3), 0)

    def test_initialization_and_interface(self, tmp_path):
        pattern_dir = tmp_path / "test_pattern"
        detector = AnomalibDetector(pattern_dir=pattern_dir)
        assert detector.mode_name == "anomalib"
        assert isinstance(detector, BaseDetector)
        assert detector.is_calibrated is False

    def test_uncalibrated_detect_returns_empty(self, synthetic_clean_frame: np.ndarray, tmp_path):
        pattern_dir = tmp_path / "test_pattern"
        detector = AnomalibDetector(pattern_dir=pattern_dir)
        detections = detector.detect(synthetic_clean_frame, {})
        assert detections == []
        assert detector.last_inference_ms == 0.0

    def test_status_reporting(self, tmp_path):
        pattern_dir = tmp_path / "test_pattern"
        detector = AnomalibDetector(pattern_dir=pattern_dir)
        status = detector.get_status()
        assert status["calibrated"] is False
        assert status["mode"] == "anomalib"
        assert "frames_dir" in status
        assert "metadata" in status

    def test_kcenter_loo_calibration_and_defect_detection(self, tmp_path):
        pattern_dir = tmp_path / "calibrated_pattern"
        detector = AnomalibDetector(pattern_dir=pattern_dir)

        # Calibra apenas com frames bons (mesmo estáticos -> aciona static_augmented)
        good_frames = [self._make_gingham_frame(dx=i * 2, dy=i) for i in range(6)]
        meta = detector.fit_from_frames(good_frames)

        assert detector.is_calibrated is True
        assert meta["calibration_version"] == AnomalibDetector.CALIBRATION_VERSION
        assert meta["coreset_method"] == "greedy_kcenter_64d"
        assert meta["threshold"] > meta["max_good_peak"]

        # 1. Tecido bom (inclusive com leve variação de brilho) não deve gerar falso positivo
        clean_test = self._make_gingham_frame(dx=5, dy=3)
        bright_test = np.clip(clean_test.astype(np.float32) * 1.12, 0, 255).astype(np.uint8)
        assert detector.detect(clean_test, {}) == []
        assert detector.detect(bright_test, {}) == []

        # 2. Defeito no centro + renderização de heatmap
        defective_center = clean_test.copy()
        cv2.circle(defective_center, (160, 100), 9, (20, 210, 20), -1)
        dets_center = detector.detect(defective_center, {"mostrar_heatmap": True})
        assert len(dets_center) >= 1
        assert dets_center[0].confidence is not None and dets_center[0].confidence >= 0.74
        overlay = detector.render_heatmap_overlay(defective_center)
        assert overlay.shape == defective_center.shape

        # 3. Defeito próximo à borda (~7% da largura, antes cego pela margem antiga de 3 patches)
        defective_border = clean_test.copy()
        cv2.circle(defective_border, (24, 100), 10, (15, 220, 20), -1)
        dets_border = detector.detect(defective_border, {})
        assert len(dets_border) >= 1

        # 4. Mancha suave de café (baixo contraste regional sobre estampa periódica)
        coffee_frame = clean_test.astype(np.float32).copy()
        coffee_mask = np.zeros(clean_test.shape[:2], dtype=np.float32)
        cv2.circle(coffee_mask, (160, 100), 26, 1.0, -1)
        coffee_mask = cv2.GaussianBlur(coffee_mask, (15, 15), 0)[..., None]
        coffee_bgr = np.array([70.0, 105.0, 145.0], dtype=np.float32)
        coffee_frame = np.clip(
            coffee_frame * (1.0 - 0.55 * coffee_mask) + coffee_bgr * (0.55 * coffee_mask),
            0,
            255,
        ).astype(np.uint8)
        dets_coffee = detector.detect(coffee_frame, {})
        assert len(dets_coffee) >= 1

        # 5. Multiplicador de sensibilidade altera effective_threshold
        detector.detect(clean_test, {"anomalib_threshold_mult": 0.85})
        st = detector.get_status()
        assert abs(st["effective_threshold"] - round(detector.threshold * 0.85, 5)) < 1e-4

        # 6. Pequeno rasgo/furo escuro dentro de um quadrado vermelho escuro (ramo Micro-Dark)
        slit_frame = clean_test.copy()
        # No padrão _make_gingham_frame(dx=5, dy=3), x=35..54 / y=17..36 cai sobre quadrado vermelho escuro
        cv2.ellipse(slit_frame, (105, 85), (6, 2), 0, 0, 360, (5, 5, 30), -1)
        dets_slit = detector.detect(slit_frame, {"anomalib_threshold_mult": 1.16})
        assert len(dets_slit) >= 1


class TestDefectTracker:
    def test_tracker_tracks_and_counts_defects(self):
        tracker = DefectTracker(
            linha_orientacao="vertical",
            frames_max_sumico=5,
            frames_min_confirmacao=2,
            distancia_max_rastreio=50,
        )
        linha_pos = 300

        # Frame 1: Objeto no lado esquerdo (x=270, y=200)
        det1 = Detection(box=(260, 190, 280, 210), centroid=(270, 200), area=400)
        tracker.update([det1], linha_pos)
        assert tracker.get_count() == 0

        # Frame 2: Mesmo objeto permanece no lado esquerdo confirmando presença (x=280, y=200)
        det2 = Detection(box=(270, 190, 290, 210), centroid=(280, 200), area=400)
        tracker.update([det2], linha_pos)
        assert tracker.get_count() == 0

        # Frame 3: Objeto cruza a linha para o lado direito (x=320, y=200)
        det3 = Detection(box=(310, 190, 330, 210), centroid=(320, 200), area=400)
        tracker.update([det3], linha_pos)
        # Deve ter contado 1 cruzamento
        assert tracker.get_count() == 1

        # Frame 4: Objeto continua no lado direito (x=340, y=200)
        det4 = Detection(box=(330, 190, 350, 210), centroid=(340, 200), area=400)
        tracker.update([det4], linha_pos)
        # Não deve duplicar a contagem
        assert tracker.get_count() == 1

    def test_tracker_reset(self):
        tracker = DefectTracker()
        det = Detection(box=(100, 100, 120, 120), centroid=(110, 110), area=400)
        tracker.update([det], 200)
        assert len(tracker.objetos) == 1

        tracker.reset()
        assert tracker.get_count() == 0
        assert len(tracker.objetos) == 0
        assert tracker.next_id == 0

    def test_horizontal_line_tracking(self):
        tracker = DefectTracker(linha_orientacao="horizontal", frames_min_confirmacao=2)
        linha_pos = 200

        # Acima da linha (y=180)
        det1 = Detection(box=(100, 170, 120, 190), centroid=(110, 180), area=400)
        tracker.update([det1], linha_pos)
        tracker.update([det1], linha_pos)
        assert tracker.get_count() == 0

        # Abaixo da linha (y=220)
        det2 = Detection(box=(100, 210, 120, 230), centroid=(110, 220), area=400)
        tracker.update([det2], linha_pos)
        assert tracker.get_count() == 1

    def test_tracker_counts_by_label_and_saves_snapshots(self, tmp_path, synthetic_defective_frame: np.ndarray):
        tracker = DefectTracker(
            linha_orientacao="vertical",
            frames_min_confirmacao=2,
            distancia_max_rastreio=60,
            snapshots_dir=tmp_path / "defects",
            max_session_snapshots=2,
        )
        linha_pos = 300

        # Defeito 1 (mancha) cruza a linha
        d1_a = Detection(box=(260, 190, 290, 220), centroid=(275, 205), area=900, label="mancha", confidence=0.95)
        d1_b = Detection(box=(310, 190, 340, 220), centroid=(325, 205), area=900, label="mancha", confidence=0.97)
        tracker.update([d1_a], linha_pos, frame=synthetic_defective_frame)
        tracker.update([d1_b], linha_pos, frame=synthetic_defective_frame)

        assert tracker.get_count() == 1
        assert tracker.get_counts_by_label() == {"mancha": 1}
        snaps = tracker.get_snapshots()
        assert len(snaps) == 1
        assert snaps[0]["label"] == "mancha"
        assert snaps[0]["url"].startswith("/defect-snapshots/")
        saved_file = tmp_path / "defects" / snaps[0]["filename"]
        assert saved_file.is_file()
        assert saved_file.read_bytes()[:2] == b"\xff\xd8"

        # Reset limpa contagem/lista em memória mas preserva o JPEG já salvo em disco
        tracker.reset()
        assert tracker.get_count() == 0
        assert tracker.get_counts_by_label() == {}
        assert tracker.get_snapshots() == []
        assert saved_file.is_file()


class TestAnomalibBoxFusion:
    def test_merge_nearby_detections_fuses_fragmented_stain_but_keeps_separate_defects(self):
        # 4 caixas adjacentes/sobrepostas de uma mesma mancha + 1 defeito distante
        dets = [
            Detection(box=(100, 100, 130, 135), centroid=(115, 117), area=900.0, label="anomalia", confidence=0.92),
            Detection(box=(104, 132, 136, 165), centroid=(120, 148), area=950.0, label="anomalia", confidence=0.97),
            Detection(box=(138, 128, 170, 168), centroid=(154, 148), area=1100.0, label="anomalia", confidence=0.99),
            Detection(box=(142, 170, 162, 188), centroid=(152, 179), area=300.0, label="anomalia", confidence=0.88),
            # Defeito distinto a >80px de distância
            Detection(box=(280, 110, 310, 140), centroid=(295, 125), area=850.0, label="anomalia", confidence=0.96),
        ]

        merged = AnomalibDetector._merge_nearby_detections(dets, max_gap_px=20.0)
        assert len(merged) == 2

        merged_sorted = sorted(merged, key=lambda d: d.box[0])
        stain = merged_sorted[0]
        other = merged_sorted[1]

        assert stain.box == (100, 100, 170, 188)
        assert stain.confidence == 0.99
        assert stain.area == 3250.0
        assert other.box == (280, 110, 310, 140)

