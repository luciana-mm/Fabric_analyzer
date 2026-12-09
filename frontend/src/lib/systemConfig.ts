export type DeltaEValue = 1 | 2 | 3;
export type SamplePointsValue = 4 | 9 | 18;
export type SystemStep = "CONFIG" | "LIGHT" | "READY";
export type ConfigView = "home" | "analysis" | "capture" | "delta" | "ambient";

export interface SystemConfig {
  version: 1;
  systemStep: SystemStep;
  activeTissueCode: string;
  deltaE: DeltaEValue;
  anomalibThresholdMult: number;
  samplePoints: SamplePointsValue;
  sampleAreaWidthPercent: number;
  sampleAreaHeightPercent: number;
  estampado: boolean;
  referenceColorHex: string;
  referenceColorRgb: {
    r: number;
    g: number;
    b: number;
  };
  ambientLightReferenceHex: string;
  ambientLightReferenceRgb: {
    r: number;
    g: number;
    b: number;
  };
  ambientLightConfigured: boolean;
  deltaConfigured: boolean;
  analysisAreaConfigured: boolean;
  colorConfigured: boolean;
  configurationSaved: boolean;
  lightCalibrated: boolean;
  updatedAt: string;
}

export const deltaEToAnomalibMult = (deltaE: DeltaEValue): number => {
  if (deltaE === 1) return 0.86;
  if (deltaE === 2) return 1.0;
  return 1.16;
};

export interface SystemFlowState {
  systemStep: SystemStep;
  configuracaoConcluida: boolean;
  luzCalibrada: boolean;
  podeCalibrarLuz: boolean;
  podeIniciar: boolean;
}

export const SYSTEM_CONFIG_STORAGE_KEY = "fabric-analyzer-system-config";
export const SYSTEM_CONFIG_VIEW_STORAGE_KEY =
  "fabric-analyzer-system-config-view";

export const defaultSystemConfig: SystemConfig = {
  version: 1,
  systemStep: "CONFIG",
  activeTissueCode: "TCD-LEGACY",
  deltaE: 3,
  anomalibThresholdMult: 1.0,
  samplePoints: 9,
  sampleAreaWidthPercent: 60,
  sampleAreaHeightPercent: 50,
  estampado: false,
  referenceColorHex: "#ffffff",
  referenceColorRgb: { r: 255, g: 255, b: 255 },
  ambientLightReferenceHex: "#000000",
  ambientLightReferenceRgb: { r: 0, g: 0, b: 0 },
  ambientLightConfigured: false,
  deltaConfigured: false,
  analysisAreaConfigured: false,
  colorConfigured: false,
  configurationSaved: false,
  lightCalibrated: false,
  updatedAt: new Date().toISOString(),
};

const systemSteps: SystemStep[] = ["CONFIG", "LIGHT", "READY"];

export const createTissueBatchCode = (): string => {
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const timePart = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
  const randomPart = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TCD-${datePart}-${timePart}-${randomPart}`;
};

export const normalizeSystemStep = (value: unknown): SystemStep => {
  return systemSteps.includes(value as SystemStep)
    ? (value as SystemStep)
    : "CONFIG";
};

export const getSystemStep = (
  config:
    | Pick<SystemConfig, "systemStep">
    | Partial<SystemConfig>
    | null
    | undefined,
): SystemStep => {
  return normalizeSystemStep(config?.systemStep);
};

export const areConfigurationFieldsComplete = (
  config: SystemConfig,
): boolean => {
  return (
    config.deltaConfigured &&
    config.analysisAreaConfigured &&
    config.colorConfigured &&
    config.ambientLightConfigured
  );
};

export const isConfigurationComplete = (config: SystemConfig): boolean => {
  return getSystemFlowState(config).configuracaoConcluida;
};

export const isLightCalibrated = (config: SystemConfig): boolean => {
  return getSystemFlowState(config).luzCalibrada;
};

const areRequiredCoreFieldsComplete = (config: SystemConfig): boolean => {
  return (
    config.deltaConfigured &&
    config.analysisAreaConfigured &&
    config.colorConfigured
  );
};

export const getSystemFlowState = (config: SystemConfig): SystemFlowState => {
  const normalized = sanitizeSystemConfig(config);
  const savedConfiguration =
    (normalized.configurationSaved &&
      areRequiredCoreFieldsComplete(normalized)) ||
    (getSystemStep(normalized) !== "CONFIG" &&
      areConfigurationFieldsComplete(normalized));
  const calibrated =
    savedConfiguration &&
    normalized.lightCalibrated &&
    getSystemStep(normalized) === "READY";
  const systemStep: SystemStep = calibrated
    ? "READY"
    : savedConfiguration
      ? "LIGHT"
      : "CONFIG";

  return {
    systemStep,
    configuracaoConcluida: savedConfiguration,
    luzCalibrada: calibrated,
    podeCalibrarLuz: savedConfiguration,
    podeIniciar: calibrated,
  };
};

export const getStartBlockedDescriptionFromFlow = (config: SystemConfig): string => {
  const flow = getSystemFlowState(config);

  if (!flow.configuracaoConcluida) {
    return "Conclua e salve as configurações antes de iniciar.";
  }

  if (!flow.luzCalibrada) {
    return "Execute a calibração da luz antes de iniciar.";
  }

  return "Sistema pronto para iniciar.";
};

const configurationPatchKeys: Array<keyof SystemConfig> = [
  "activeTissueCode",
  "deltaE",
  "samplePoints",
  "sampleAreaWidthPercent",
  "sampleAreaHeightPercent",
  "estampado",
  "referenceColorHex",
  "referenceColorRgb",
  "ambientLightReferenceHex",
  "ambientLightReferenceRgb",
  "ambientLightConfigured",
  "deltaConfigured",
  "analysisAreaConfigured",
  "colorConfigured",
  "configurationSaved",
];

const patchTouchesConfiguration = (value: Partial<SystemConfig>): boolean => {
  return configurationPatchKeys.some((key) =>
    Object.prototype.hasOwnProperty.call(value, key),
  );
};

const normalizeNumber = (
  value: unknown,
  fallback: number,
  min = 0,
  max = 100,
): number => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return fallback;
  return Math.min(max, Math.max(min, numberValue));
};

const normalizeDeltaE = (value: unknown): DeltaEValue => {
  if (value === 1 || value === 2 || value === 3) return value;
  return defaultSystemConfig.deltaE;
};

const normalizeSamplePoints = (value: unknown): SamplePointsValue => {
  if (value === 4 || value === 9 || value === 18) return value;
  return defaultSystemConfig.samplePoints;
};

export const sanitizeSystemConfig = (
  value: Partial<SystemConfig> | null | undefined,
): SystemConfig => {
  const source = value ?? {};
  const sourceConfig = source as Partial<SystemConfig> & {
    configurationSaved?: unknown;
  };
  const systemStep = normalizeSystemStep(sourceConfig.systemStep);

  const normalizedDeltaE = normalizeDeltaE(sourceConfig.deltaE);
  const fallbackMult =
    sourceConfig.deltaE === 1 || sourceConfig.deltaE === 2 || sourceConfig.deltaE === 3
      ? deltaEToAnomalibMult(normalizedDeltaE)
      : defaultSystemConfig.anomalibThresholdMult;

  return {
    version: 1,
    estampado: Boolean(sourceConfig.estampado),
    systemStep,
    activeTissueCode:
      typeof sourceConfig.activeTissueCode === "string" &&
      sourceConfig.activeTissueCode.trim().length > 0
        ? sourceConfig.activeTissueCode.trim()
        : createTissueBatchCode(),
    deltaE: normalizedDeltaE,
    anomalibThresholdMult: Number(
      normalizeNumber(sourceConfig.anomalibThresholdMult, fallbackMult, 0.65, 1.6).toFixed(2),
    ),
    samplePoints: normalizeSamplePoints(sourceConfig.samplePoints),
    sampleAreaWidthPercent: normalizeNumber(
      sourceConfig.sampleAreaWidthPercent,
      defaultSystemConfig.sampleAreaWidthPercent,
    ),
    sampleAreaHeightPercent: normalizeNumber(
      sourceConfig.sampleAreaHeightPercent,
      defaultSystemConfig.sampleAreaHeightPercent,
    ),
    referenceColorHex:
      typeof sourceConfig.referenceColorHex === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(sourceConfig.referenceColorHex)
        ? sourceConfig.referenceColorHex
        : defaultSystemConfig.referenceColorHex,
    referenceColorRgb: {
      r: normalizeNumber(
        sourceConfig.referenceColorRgb?.r,
        defaultSystemConfig.referenceColorRgb.r,
        0,
        255,
      ),
      g: normalizeNumber(
        sourceConfig.referenceColorRgb?.g,
        defaultSystemConfig.referenceColorRgb.g,
        0,
        255,
      ),
      b: normalizeNumber(
        sourceConfig.referenceColorRgb?.b,
        defaultSystemConfig.referenceColorRgb.b,
        0,
        255,
      ),
    },
    ambientLightReferenceHex:
      typeof sourceConfig.ambientLightReferenceHex === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(sourceConfig.ambientLightReferenceHex)
        ? sourceConfig.ambientLightReferenceHex
        : defaultSystemConfig.ambientLightReferenceHex,
    ambientLightReferenceRgb: {
      r: normalizeNumber(
        sourceConfig.ambientLightReferenceRgb?.r,
        defaultSystemConfig.ambientLightReferenceRgb.r,
        0,
        255,
      ),
      g: normalizeNumber(
        sourceConfig.ambientLightReferenceRgb?.g,
        defaultSystemConfig.ambientLightReferenceRgb.g,
        0,
        255,
      ),
      b: normalizeNumber(
        sourceConfig.ambientLightReferenceRgb?.b,
        defaultSystemConfig.ambientLightReferenceRgb.b,
        0,
        255,
      ),
    },
    ambientLightConfigured: Boolean(sourceConfig.ambientLightConfigured),
    deltaConfigured: Boolean(sourceConfig.deltaConfigured),
    analysisAreaConfigured: Boolean(sourceConfig.analysisAreaConfigured),
    colorConfigured: Boolean(sourceConfig.colorConfigured),
    configurationSaved:
      Boolean(sourceConfig.configurationSaved) &&
      typeof sourceConfig.activeTissueCode === "string" &&
      sourceConfig.activeTissueCode.trim().length > 0,
    lightCalibrated:
      Boolean(sourceConfig.lightCalibrated) && systemStep === "READY",
    updatedAt:
      typeof sourceConfig.updatedAt === "string"
        ? sourceConfig.updatedAt
        : new Date().toISOString(),
  };
};

export const mergeSystemConfigPatch = (
  currentConfig: SystemConfig,
  value: Partial<SystemConfig>,
): SystemConfig => {
  const touchesConfiguration = patchTouchesConfiguration(value);
  const systemStep = value.systemStep
    ? normalizeSystemStep(value.systemStep)
    : touchesConfiguration
      ? "CONFIG"
      : currentConfig.systemStep;
  const configurationSaved =
    touchesConfiguration &&
    !Object.prototype.hasOwnProperty.call(value, "configurationSaved")
      ? false
      : (value.configurationSaved ?? currentConfig.configurationSaved);

  return sanitizeSystemConfig({
    ...currentConfig,
    ...value,
    configurationSaved,
    systemStep,
    updatedAt: new Date().toISOString(),
  });
};

const getScopedStorageKey = (
  baseKey: string,
  scopeKey?: string | null,
): string => {
  return scopeKey ? `${baseKey}:${scopeKey}` : baseKey;
};

export const getSystemConfigStorageKey = (scopeKey?: string | null): string => {
  return getScopedStorageKey(SYSTEM_CONFIG_STORAGE_KEY, scopeKey);
};

export const getSystemConfigViewStorageKey = (
  scopeKey?: string | null,
): string => {
  return getScopedStorageKey(SYSTEM_CONFIG_VIEW_STORAGE_KEY, scopeKey);
};

export const loadSystemConfig = (scopeKey?: string | null): SystemConfig => {
  if (typeof window === "undefined") {
    return defaultSystemConfig;
  }

  const raw = window.localStorage.getItem(getSystemConfigStorageKey(scopeKey));
  if (!raw) {
    return defaultSystemConfig;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<SystemConfig>;
    return sanitizeSystemConfig(parsed);
  } catch {
    return defaultSystemConfig;
  }
};

export const saveSystemConfig = (
  value: Partial<SystemConfig>,
  scopeKey?: string | null,
): SystemConfig => {
  const currentConfig = loadSystemConfig(scopeKey);
  const nextConfig = mergeSystemConfigPatch(currentConfig, value);

  if (typeof window !== "undefined") {
    window.localStorage.setItem(
      getSystemConfigStorageKey(scopeKey),
      JSON.stringify(nextConfig),
    );
  }

  return nextConfig;
};

export const cacheSystemConfig = (
  config: SystemConfig,
  scopeKey?: string | null,
): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(
    getSystemConfigStorageKey(scopeKey),
    JSON.stringify(sanitizeSystemConfig(config)),
  );
};

export const loadSystemConfigView = (scopeKey?: string | null): ConfigView => {
  if (typeof window === "undefined") {
    return "home";
  }

  const value = window.localStorage.getItem(
    getSystemConfigViewStorageKey(scopeKey),
  );
  if (
    value === "home" ||
    value === "analysis" ||
    value === "capture" ||
    value === "delta" ||
    value === "ambient"
  ) {
    return value;
  }

  return "home";
};

export const saveSystemConfigView = (
  view: ConfigView,
  scopeKey?: string | null,
): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(getSystemConfigViewStorageKey(scopeKey), view);
};

export const clearSystemConfigCache = (scopeKey?: string | null): void => {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.removeItem(SYSTEM_CONFIG_STORAGE_KEY);
  window.localStorage.removeItem(SYSTEM_CONFIG_VIEW_STORAGE_KEY);
  if (scopeKey) {
    window.localStorage.removeItem(getSystemConfigStorageKey(scopeKey));
    window.localStorage.removeItem(getSystemConfigViewStorageKey(scopeKey));
  }

  for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
    const key = window.localStorage.key(i);
    if (
      key &&
      (key.startsWith(SYSTEM_CONFIG_STORAGE_KEY) ||
        key.startsWith(SYSTEM_CONFIG_VIEW_STORAGE_KEY))
    ) {
      window.localStorage.removeItem(key);
    }
  }
};
