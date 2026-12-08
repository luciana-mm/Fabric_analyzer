-- Adiciona colunas JSONB para quebra de defeitos por classe (OpenCV / Anomalib / YOLO)
-- e metadados dos recortes JPEG de evidência capturados pelo DefectTracker.
ALTER TABLE public.analysis_records
  ADD COLUMN IF NOT EXISTS defect_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS defect_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb;
