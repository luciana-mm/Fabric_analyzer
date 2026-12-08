-- ============================================================
-- FABRIC ANALYZER - SCHEMA COMPLETO DO BANCO
-- PostgreSQL 14+
-- ============================================================

-- ============================================================
-- 1. ENUMS
-- ============================================================
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('operador', 'gestor');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.analysis_item_type AS ENUM ('tecido', 'pecas');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 2. TABELA USERS (Autenticação)
-- ============================================================
DROP TABLE IF EXISTS public.stream_events CASCADE;
DROP TABLE IF EXISTS public.camera_devices CASCADE;
DROP TABLE IF EXISTS public.dvr_devices CASCADE;
DROP TABLE IF EXISTS public.analysis_records CASCADE;
DROP TABLE IF EXISTS public.operator_configurations CASCADE;
DROP TABLE IF EXISTS public.user_roles CASCADE;
DROP TABLE IF EXISTS public.profiles CASCADE;
DROP TABLE IF EXISTS public.users CASCADE;

CREATE TABLE public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON public.users(email);

-- ============================================================
-- 3. TABELA PROFILES (Informações Estendidas)
-- ============================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  display_name TEXT,
  employee_code TEXT,
  shift TEXT,
  job_title TEXT,
  department TEXT,
  active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_profiles_user_id ON public.profiles(user_id);

-- ============================================================
-- 4. TABELA USER_ROLES (Autorização)
-- ============================================================
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  role app_role NOT NULL DEFAULT 'operador',
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);

-- ============================================================
-- 5. TABELA OPERATOR_CONFIGURATIONS (Configurações por Operador)
-- ============================================================
CREATE TABLE public.operator_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  
  -- Configurações de Análise
  delta_e SMALLINT DEFAULT 3 CHECK (delta_e IN (1, 2, 3)),
  sample_points SMALLINT DEFAULT 9 CHECK (sample_points IN (4, 9, 18)),
  sample_area_width_percent NUMERIC(5, 2) DEFAULT 60 CHECK (sample_area_width_percent >= 0 AND sample_area_width_percent <= 100),
  sample_area_height_percent NUMERIC(5, 2) DEFAULT 50 CHECK (sample_area_height_percent >= 0 AND sample_area_height_percent <= 100),
  estampado BOOLEAN DEFAULT false,
  
  -- Cor de Referência (Hex)
  reference_color_hex VARCHAR(7) CHECK (reference_color_hex IS NULL OR reference_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  reference_color_r SMALLINT CHECK (reference_color_r IS NULL OR (reference_color_r >= 0 AND reference_color_r <= 255)),
  reference_color_g SMALLINT CHECK (reference_color_g IS NULL OR (reference_color_g >= 0 AND reference_color_g <= 255)),
  reference_color_b SMALLINT CHECK (reference_color_b IS NULL OR (reference_color_b >= 0 AND reference_color_b <= 255)),
  
  -- Luz Ambiente de Referência
  ambient_light_configured BOOLEAN DEFAULT false,
  ambient_light_reference_hex VARCHAR(7) CHECK (ambient_light_reference_hex IS NULL OR ambient_light_reference_hex ~ '^#[0-9A-Fa-f]{6}$'),
  ambient_light_reference_r SMALLINT CHECK (ambient_light_reference_r IS NULL OR (ambient_light_reference_r >= 0 AND ambient_light_reference_r <= 255)),
  ambient_light_reference_g SMALLINT CHECK (ambient_light_reference_g IS NULL OR (ambient_light_reference_g >= 0 AND ambient_light_reference_g <= 255)),
  ambient_light_reference_b SMALLINT CHECK (ambient_light_reference_b IS NULL OR (ambient_light_reference_b >= 0 AND ambient_light_reference_b <= 255)),
  
  -- Status de Configuração
  delta_configured BOOLEAN DEFAULT false,
  analysis_area_configured BOOLEAN DEFAULT false,
  color_configured BOOLEAN DEFAULT false,
  light_calibrated BOOLEAN DEFAULT false,
  
  -- Estado do Sistema
  system_step VARCHAR(50) DEFAULT 'CONFIG' CHECK (system_step IN ('CONFIG', 'LIGHT', 'READY')),
  
  -- Estado da UI
  active_tissue_code TEXT,
  active_view TEXT DEFAULT 'MAIN',
  
  -- Timestamps
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_operator_configs_user_id ON public.operator_configurations(user_id);

-- ============================================================
-- 6. TABELA ANALYSIS_RECORDS (Resultados de Análise)
-- ============================================================
CREATE TABLE public.analysis_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reference_code TEXT NOT NULL UNIQUE,
  
  -- Informações de Análise
  tissue_type TEXT NOT NULL,
  tissue_batch_code TEXT,
  analysis_type analysis_item_type DEFAULT 'tecido',
  result VARCHAR(50) NOT NULL CHECK (result IN ('ok', 'fail')),
  failure_reason TEXT,
  
  -- Métricas de Performance
  processing_time_ms INTEGER NOT NULL CHECK (processing_time_ms > 0),
  
  -- Métricas de Cor
  delta_e_measured NUMERIC(8, 4),
  delta_e_threshold SMALLINT CHECK (delta_e_threshold IS NULL OR delta_e_threshold IN (1, 2, 3)),
  precision_percent NUMERIC(5, 2) CHECK (precision_percent IS NULL OR (precision_percent >= 0 AND precision_percent <= 100)),
  required_precision_percent NUMERIC(5, 2) CHECK (required_precision_percent IS NULL OR (required_precision_percent >= 0 AND required_precision_percent <= 100)),
  comparison_method TEXT DEFAULT 'CIEDE2000',
  
  -- Métricas de Defeitos Físicos e Tipo de Inspeção (OpenCV Liso vs Anomalib Detalhado)
  defect_count INTEGER NOT NULL DEFAULT 0 CHECK (defect_count >= 0),
  is_patterned BOOLEAN NOT NULL DEFAULT false,
  defect_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  defect_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Cores (Hex)
  reference_color_hex VARCHAR(7) CHECK (reference_color_hex IS NULL OR reference_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  measured_color_hex VARCHAR(7) CHECK (measured_color_hex IS NULL OR measured_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  
  -- Timestamps
  analyzed_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- Índices para Performance
CREATE INDEX idx_analysis_operator_analyzed ON public.analysis_records(operator_user_id, analyzed_at DESC);
CREATE INDEX idx_analysis_result ON public.analysis_records(result);
CREATE INDEX idx_analysis_analyzed_at ON public.analysis_records(analyzed_at DESC);
CREATE INDEX idx_analysis_tissue_batch ON public.analysis_records(tissue_batch_code);
CREATE INDEX idx_analysis_type ON public.analysis_records(analysis_type);
CREATE INDEX idx_analysis_is_patterned ON public.analysis_records(is_patterned);

-- ============================================================
-- 7. INSERIR USUÁRIOS PADRÃO
-- ============================================================
INSERT INTO public.users (email, password_hash) VALUES
  ('operador@empresa.com', 'ab31411c298996a2ce6d6eb3a19d1fd8.1d1a370733f31475e0acacde2bc7e04d32ce90e0a0e5c35e18cb26ac101ee29d1e2b8f98c758a226f32c7bb828f43efaa197336a3cdc38bbc504d520308d6c4e'),
  ('gestor@empresa.com', '278e1f5acf8b4af28832650c8f233006.4dcb03deb9822fafd3fd29547e078d9324b1f81e1ea671872b6810d821129e4ffb39b89beae31caec8723044886294276e5595adf1e9c943f51c8f5cc5a01de7');

-- ============================================================
-- 8. CRIAR PERFIS PADRÃO
-- ============================================================
INSERT INTO public.profiles (user_id, display_name, employee_code, job_title, shift, department, active)
SELECT id, 'Operador Padrão', 'OP001', 'Operador de Câmera', 'Diurno', 'Produção', true
FROM public.users WHERE email = 'operador@empresa.com';

INSERT INTO public.profiles (user_id, display_name, employee_code, job_title, shift, department, active)
SELECT id, 'Gestor Padrão', 'GS001', 'Gestor de Qualidade', 'Administrativo', 'Qualidade', true
FROM public.users WHERE email = 'gestor@empresa.com';

-- ============================================================
-- 9. ATRIBUIR ROLES
-- ============================================================
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'operador'::app_role FROM public.users WHERE email = 'operador@empresa.com';

INSERT INTO public.user_roles (user_id, role)
SELECT id, 'gestor'::app_role FROM public.users WHERE email = 'gestor@empresa.com';

-- ============================================================
-- 10. CRIAR CONFIGURAÇÕES PADRÃO DO OPERADOR
-- ============================================================
INSERT INTO public.operator_configurations (
  user_id,
  delta_e,
  sample_points,
  sample_area_width_percent,
  reference_color_hex,
  reference_color_r,
  reference_color_g,
  reference_color_b,
  delta_configured,
  analysis_area_configured,
  color_configured,
  light_calibrated,
  system_step,
  active_view
)
SELECT 
  id,
  3,
  9,
  60,
  '#FFFFFF',
  255,
  255,
  255,
  false,
  false,
  false,
  false,
  'CONFIG',
  'MAIN'
FROM public.users WHERE email = 'operador@empresa.com';

-- ============================================================
-- 11. DADOS DE REFERÊNCIA (Análises Exemplo)
-- ============================================================
-- Inserir algumas análises de exemplo (comentado)
-- INSERT INTO public.analysis_records (
--   operator_user_id, reference_code, tissue_type, tissue_batch_code,
--   result, processing_time_ms, delta_e_measured, delta_e_threshold,
--   precision_percent, required_precision_percent,
--   reference_color_hex, measured_color_hex, analysis_type
-- )
-- SELECT 
--   id, 'REF-001', 'Algodão', 'BATCH-2026-07-001',
--   'ok', 150, 1.5, 2, 95.5, 90.0,
--   '#FFFFFF', '#FEFEFE', 'tecido'::analysis_item_type
-- FROM public.users WHERE email = 'operador@empresa.com';

-- ============================================================
-- 12. SENHAS PADRÃO (Referência)
-- ============================================================
-- operador@empresa.com: operador123
-- gestor@empresa.com: gestor123
--
-- Os hashes foram gerados com scrypt (algoritmo seguro)
-- Formato: salt.derivedkey


-- ============================================================
-- 13. MÓDULO CFTV / DVR E CÂMERAS INDUSTRIAIS
-- ============================================================
DO $$ BEGIN
  CREATE TYPE public.dvr_brand AS ENUM (
    'hikvision',
    'intelbras',
    'dahua',
    'onvif',
    'droidcam',
    'generic',
    'mock'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.device_connection_status AS ENUM (
    'online',
    'offline',
    'connecting',
    'error'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.stream_event_severity AS ENUM (
    'info',
    'warning',
    'error',
    'critical'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.dvr_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) NOT NULL,
  brand public.dvr_brand NOT NULL DEFAULT 'hikvision',
  host VARCHAR(255) NOT NULL,
  rtsp_port INTEGER NOT NULL DEFAULT 554,
  http_port INTEGER NOT NULL DEFAULT 80,
  sdk_port INTEGER DEFAULT 8000,
  username VARCHAR(100) NOT NULL,
  password_encrypted TEXT NOT NULL,
  total_channels INTEGER NOT NULL DEFAULT 1 CHECK (total_channels >= 1 AND total_channels <= 128),
  status public.device_connection_status NOT NULL DEFAULT 'offline',
  last_checked_at TIMESTAMPTZ,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_dvr_devices_brand ON public.dvr_devices(brand);
CREATE INDEX IF NOT EXISTS idx_dvr_devices_status ON public.dvr_devices(status);

CREATE TABLE IF NOT EXISTS public.camera_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dvr_id UUID REFERENCES public.dvr_devices(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  channel_number INTEGER NOT NULL DEFAULT 1,
  stream_url_main TEXT,
  stream_url_sub TEXT,
  snapshot_url TEXT,
  resolution_width INTEGER,
  resolution_height INTEGER,
  fps INTEGER DEFAULT 12,
  is_operator_default BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  status public.device_connection_status NOT NULL DEFAULT 'offline',
  last_frame_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_camera_devices_dvr_id ON public.camera_devices(dvr_id);
CREATE INDEX IF NOT EXISTS idx_camera_devices_status ON public.camera_devices(status);
CREATE INDEX IF NOT EXISTS idx_camera_devices_operator_default ON public.camera_devices(is_operator_default);

CREATE TABLE IF NOT EXISTS public.stream_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id UUID NOT NULL REFERENCES public.camera_devices(id) ON DELETE CASCADE,
  event_type VARCHAR(50) NOT NULL,
  severity public.stream_event_severity NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stream_events_camera_id ON public.stream_events(camera_id);
CREATE INDEX IF NOT EXISTS idx_stream_events_created_at ON public.stream_events(created_at DESC);

-- Dispositivo padrão (Hikvision do projeto)
INSERT INTO public.dvr_devices (
  name, brand, host, rtsp_port, http_port, sdk_port, username, password_encrypted, total_channels, status, metadata
)
VALUES (
  'Hikvision Linha Industrial 01',
  'hikvision',
  '192.168.1.64',
  554,
  80,
  8000,
  'admin',
  'configured_in_env',
  1,
  'online',
  '{"notes": "Câmera principal de inspeção contínua de rolos de tecido", "channel": 101}'::jsonb
)
ON CONFLICT DO NOTHING;

INSERT INTO public.camera_devices (
  dvr_id, name, channel_number, stream_url_main, stream_url_sub, snapshot_url, fps, is_operator_default, is_active, status
)
SELECT 
  d.id,
  'Câmera Superior Têxtil (Canal 101)',
  101,
  'rtsp://admin:****@192.168.1.64:554/Streaming/Channels/101',
  'rtsp://admin:****@192.168.1.64:554/Streaming/Channels/102',
  'http://192.168.1.64/ISAPI/Streaming/channels/101/picture',
  12,
  true,
  true,
  'online'
FROM public.dvr_devices d
WHERE d.host = '192.168.1.64'
LIMIT 1
ON CONFLICT DO NOTHING;

-- ============================================================
-- 14. CONFIGURAÇÕES DINÂMICAS DE RUNTIME (Substituição de JSONs)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.system_runtime_settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO public.system_runtime_settings (key, value)
VALUES
  ('color_reference', '{"ref_a": null, "ref_b": null, "paleta": null}'::jsonb),
  ('active_operator_camera', '{"camera_id": "", "camera_name": "Câmera Superior Têxtil (Canal 101)", "brand": "hikvision", "stream_url": "", "channel": "101"}'::jsonb)
ON CONFLICT (key) DO NOTHING;
