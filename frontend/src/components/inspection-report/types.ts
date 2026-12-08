import {
  type AnalysisRecord,
  type DefectSnapshot,
  type FailureCategoryKey,
  FAILURE_CATEGORY_LABELS,
  classifyFailureCategories,
} from "@/hooks/useDashboardData";

export type ReportPeriodFilter = "all" | "today" | "7d" | "30d" | "custom";
export type ReportFabricFilter = "all" | "plain" | "patterned";

export interface InspectionReportFilters {
  period: ReportPeriodFilter;
  customStart: string;
  customEnd: string;
  batchCode: string; // "" = todos
  fabricType: ReportFabricFilter;
}

export interface ReportOperatorInfo {
  name: string;
  code?: string;
  shift?: string;
  role?: string;
}

export interface ReportInspectionParams {
  deltaE?: number | null;
  requiredPrecisionPercent?: number | null;
  sampleAreaWidthPercent?: number | null;
  sampleAreaHeightPercent?: number | null;
  samplePoints?: number | null;
  anomalibThresholdMult?: number | null;
  activeBatchCode?: string | null;
  isPatternedActive?: boolean;
}

export interface FailureCauseItem {
  key: FailureCategoryKey;
  label: string;
  count: number;
  percentage: number;
}

export interface DefectTypeBreakdownItem {
  key: string;
  label: string;
  count: number;
  percentage: number;
  yoloReady: boolean;
}

export interface DefectsTimelinePoint {
  id: string;
  label: string;
  fullLabel: string;
  defects: number;
  readings: number;
  failedReadings: number;
}

export interface DefectEvidenceItem extends DefectSnapshot {
  batchCode: string;
  referenceCode: string;
  analyzedAt: string;
  isPatterned: boolean;
}

export interface NormalizedReading {
  id: string;
  referenceCode: string;
  batchCode: string;
  result: "ok" | "fail";
  analyzedAt: string;
  processingTimeMs: number;
  defectCount: number;
  isPatterned: boolean;
  deltaEMeasured: number | null;
  deltaEThreshold: number | null;
  precisionPercent: number | null;
  requiredPrecisionPercent: number | null;
  referenceColorHex: string | null;
  measuredColorHex: string | null;
  comparisonMethod: string;
  failureReason: string | null;
  failureCategories: FailureCategoryKey[];
  defectBreakdown: Record<string, number>;
  defectSnapshots: DefectSnapshot[];
}

export interface GroupedBatchItem {
  batchCode: string;
  totalReadings: number;
  approvedReadings: number;
  rejectedReadings: number;
  totalDefects: number;
  avgDeltaE: number | null;
  maxDeltaE: number | null;
  fabricKind: "plain" | "patterned" | "mixed";
  firstAnalyzedAt: string;
  lastAnalyzedAt: string;
  readings: NormalizedReading[];
}

export interface ComputedInspectionReport {
  totalReadings: number;
  totalBatches: number;
  approvedReadings: number;
  rejectedReadings: number;
  approvalRate: number;
  rejectionRate: number;
  plainReadings: number;
  patternedReadings: number;
  totalDefects: number;
  plainDefects: number;
  patternedDefects: number;
  avgDefectsPerReading: number;
  avgDeltaE: number | null;
  maxDeltaE: number | null;
  deltaEReadingCount: number;
  avgProcessingTimeMs: number;
  observedDeltaEThreshold: number | null;
  observedRequiredPrecision: number | null;
  failureCauses: FailureCauseItem[];
  totalFailureCauseOccurrences: number;
  defectTypes: DefectTypeBreakdownItem[];
  timeline: DefectsTimelinePoint[];
  evidences: DefectEvidenceItem[];
  batches: GroupedBatchItem[];
}

export const YOLO_DEFECT_CLASSES: Array<{ key: string; label: string }> = [
  { key: "furo", label: "Furo" },
  { key: "mancha", label: "Mancha" },
  { key: "fio_puxado", label: "Fio puxado" },
  { key: "tonalidade", label: "Tonalidade" },
  { key: "anomalia", label: "Anomalia (Anomalib)" },
];

export const DEFECT_CLASS_LABELS: Record<string, string> = {
  furo: "Furo",
  mancha: "Mancha",
  fio_puxado: "Fio puxado",
  tonalidade: "Tonalidade",
  anomalia: "Anomalia (Anomalib)",
};

const toNumberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export const getRecordBatchCode = (record: AnalysisRecord): string => {
  const code = record.tissue_batch_code?.trim() || record.tissue_type?.trim();
  return code || "SEM-LOTE";
};

export const isRecordPatterned = (record: AnalysisRecord): boolean => {
  return (
    Boolean(record.is_patterned) ||
    record.comparison_method === "ANOMALIB_PATCHCORE"
  );
};

export const formatSecondsLabel = (ms: number): string => {
  if (!Number.isFinite(ms) || ms <= 0) return "0,0s";
  return `${(ms / 1000).toFixed(1).replace(".", ",")}s`;
};

const parseLocalDayStart = (isoDate: string): number | null => {
  if (!isoDate) return null;
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0).getTime();
};

const parseLocalDayEnd = (isoDate: string): number | null => {
  if (!isoDate) return null;
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime();
};

export const filterAnalysisRecords = (
  records: AnalysisRecord[],
  filters: InspectionReportFilters,
): AnalysisRecord[] => {
  const now = new Date();
  let startMs: number | null = null;
  let endMs: number | null = null;

  if (filters.period === "today") {
    startMs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    ).getTime();
  } else if (filters.period === "7d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    d.setHours(0, 0, 0, 0);
    startMs = d.getTime();
  } else if (filters.period === "30d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 29);
    d.setHours(0, 0, 0, 0);
    startMs = d.getTime();
  } else if (filters.period === "custom") {
    startMs = parseLocalDayStart(filters.customStart);
    endMs = parseLocalDayEnd(filters.customEnd);
  }

  return records.filter((record) => {
    const analyzedMs = new Date(record.analyzed_at).getTime();
    if (startMs !== null && (!Number.isFinite(analyzedMs) || analyzedMs < startMs)) {
      return false;
    }
    if (endMs !== null && (!Number.isFinite(analyzedMs) || analyzedMs > endMs)) {
      return false;
    }

    if (filters.batchCode && getRecordBatchCode(record) !== filters.batchCode) {
      return false;
    }

    const patterned = isRecordPatterned(record);
    if (filters.fabricType === "plain" && patterned) {
      return false;
    }
    if (filters.fabricType === "patterned" && !patterned) {
      return false;
    }

    return true;
  });
};

const parseBreakdown = (raw: unknown): Record<string, number> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const num = Number(val);
    if (key.trim() && Number.isFinite(num) && num > 0) {
      out[key.trim().toLowerCase()] = Math.round(num);
    }
  }
  return out;
};

const parseSnapshots = (raw: unknown): DefectSnapshot[] => {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is DefectSnapshot =>
      Boolean(
        item &&
          typeof item === "object" &&
          typeof (item as DefectSnapshot).filename === "string" &&
          typeof (item as DefectSnapshot).url === "string",
      ),
  );
};

export const computeInspectionReport = (
  records: AnalysisRecord[],
): ComputedInspectionReport => {
  const normalized: NormalizedReading[] = records.map((record, index) => {
    const patterned = isRecordPatterned(record);
    const batchCode = getRecordBatchCode(record);
    const rawDeltaE = toNumberOrNull(record.delta_e_measured);
    // Leituras Anomalib gravam delta_e_measured=0 como placeholder; só contabilizamos ΔE para tecido liso
    const deltaEMeasured = !patterned ? rawDeltaE : null;

    return {
      id: record.id || `${record.reference_code}-${index}`,
      referenceCode: record.reference_code,
      batchCode,
      result: record.result,
      analyzedAt: record.analyzed_at,
      processingTimeMs: Math.max(0, Number(record.processing_time_ms ?? 0)),
      defectCount: Math.max(0, Number(record.defect_count ?? 0)),
      isPatterned: patterned,
      deltaEMeasured,
      deltaEThreshold: toNumberOrNull(record.delta_e_threshold),
      precisionPercent: toNumberOrNull(record.precision_percent),
      requiredPrecisionPercent: toNumberOrNull(record.required_precision_percent),
      referenceColorHex: record.reference_color_hex ?? null,
      measuredColorHex: record.measured_color_hex ?? null,
      comparisonMethod:
        record.comparison_method ||
        (patterned ? "ANOMALIB_PATCHCORE" : "CIEDE2000"),
      failureReason: record.failure_reason ?? null,
      failureCategories: classifyFailureCategories(record),
      defectBreakdown: parseBreakdown(record.defect_breakdown),
      defectSnapshots: parseSnapshots(record.defect_snapshots),
    };
  });

  const totalReadings = normalized.length;
  const approvedReadings = normalized.filter((r) => r.result === "ok").length;
  const rejectedReadings = totalReadings - approvedReadings;
  const approvalRate =
    totalReadings === 0
      ? 0
      : Number(((approvedReadings / totalReadings) * 100).toFixed(1));
  const rejectionRate =
    totalReadings === 0
      ? 0
      : Number(((rejectedReadings / totalReadings) * 100).toFixed(1));

  const patternedItems = normalized.filter((r) => r.isPatterned);
  const plainItems = normalized.filter((r) => !r.isPatterned);
  const patternedReadings = patternedItems.length;
  const plainReadings = plainItems.length;

  const patternedDefects = patternedItems.reduce((s, r) => s + r.defectCount, 0);
  const plainDefects = plainItems.reduce((s, r) => s + r.defectCount, 0);
  const totalDefects = patternedDefects + plainDefects;
  const avgDefectsPerReading =
    totalReadings === 0 ? 0 : Number((totalDefects / totalReadings).toFixed(2));

  const deltaEValues = normalized
    .map((r) => r.deltaEMeasured)
    .filter((v): v is number => v !== null);
  const avgDeltaE =
    deltaEValues.length === 0
      ? null
      : Number(
          (
            deltaEValues.reduce((sum, v) => sum + v, 0) / deltaEValues.length
          ).toFixed(2),
        );
  const maxDeltaE =
    deltaEValues.length === 0
      ? null
      : Number(Math.max(...deltaEValues).toFixed(2));

  const avgProcessingTimeMs =
    totalReadings === 0
      ? 0
      : Math.round(
          normalized.reduce((sum, r) => sum + r.processingTimeMs, 0) /
            totalReadings,
        );

  const observedDeltaEThreshold =
    normalized.find((r) => !r.isPatterned && r.deltaEThreshold !== null)
      ?.deltaEThreshold ??
    normalized.find((r) => r.deltaEThreshold !== null)?.deltaEThreshold ??
    null;

  const observedRequiredPrecision =
    normalized.find(
      (r) => !r.isPatterned && r.requiredPrecisionPercent !== null,
    )?.requiredPrecisionPercent ?? null;

  // 1. Causas de falha agrupadas nas 4 categorias padronizadas
  const causeCounts: Record<FailureCategoryKey, number> = {
    delta_e: 0,
    physical_defects: 0,
    precision: 0,
    anomalib: 0,
  };
  for (const reading of normalized) {
    if (reading.result !== "fail") continue;
    for (const cat of reading.failureCategories) {
      causeCounts[cat] += 1;
    }
  }
  const totalFailureCauseOccurrences = Object.values(causeCounts).reduce(
    (s, n) => s + n,
    0,
  );
  const failureCauses: FailureCauseItem[] = (
    Object.keys(causeCounts) as FailureCategoryKey[]
  )
    .map((key) => ({
      key,
      label: FAILURE_CATEGORY_LABELS[key],
      count: causeCounts[key],
      percentage:
        totalFailureCauseOccurrences === 0
          ? 0
          : Number(
              ((causeCounts[key] / totalFailureCauseOccurrences) * 100).toFixed(
                1,
              ),
            ),
    }))
    .sort((a, b) => b.count - a.count);

  // 2. Quebra por tipo de defeito (alimentada por defect_breakdown e pronta para YOLO)
  const typeTotals: Record<string, number> = {};
  for (const cls of YOLO_DEFECT_CLASSES) {
    typeTotals[cls.key] = 0;
  }
  for (const reading of normalized) {
    const entries = Object.entries(reading.defectBreakdown);
    if (entries.length > 0) {
      for (const [k, cnt] of entries) {
        typeTotals[k] = (typeTotals[k] ?? 0) + cnt;
      }
    } else if (reading.defectCount > 0 && reading.isPatterned) {
      // Leituras Anomalib antigas sem breakdown gravado entram em "anomalia"
      typeTotals.anomalia = (typeTotals.anomalia ?? 0) + reading.defectCount;
    }
  }
  const totalClassifiedDefects = Object.values(typeTotals).reduce(
    (s, n) => s + n,
    0,
  );
  const defectTypes: DefectTypeBreakdownItem[] = Object.entries(typeTotals).map(
    ([key, count]) => ({
      key,
      label: DEFECT_CLASS_LABELS[key] ?? key,
      count,
      percentage:
        totalClassifiedDefects === 0
          ? 0
          : Number(((count / totalClassifiedDefects) * 100).toFixed(1)),
      yoloReady: key !== "anomalia",
    }),
  );

  // 3. Série temporal de defeitos (ordem cronológica)
  const chronological = [...normalized].sort(
    (a, b) =>
      new Date(a.analyzedAt).getTime() - new Date(b.analyzedAt).getTime(),
  );
  const distinctDays = new Set(
    chronological.map((r) => {
      const d = new Date(r.analyzedAt);
      return Number.isNaN(d.getTime())
        ? "unknown"
        : `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    }),
  );

  let timeline: DefectsTimelinePoint[] = [];
  if (chronological.length <= 16) {
    timeline = chronological.map((r, idx) => {
      const d = new Date(r.analyzedAt);
      const timeStr = Number.isNaN(d.getTime())
        ? `#${idx + 1}`
        : distinctDays.size > 1
          ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
          : d.toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            });
      const fullStr = Number.isNaN(d.getTime())
        ? r.batchCode
        : `${d.toLocaleString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })} · ${r.batchCode}`;
      return {
        id: r.id,
        label: timeStr,
        fullLabel: fullStr,
        defects: r.defectCount,
        readings: 1,
        failedReadings: r.result === "fail" ? 1 : 0,
      };
    });
  } else {
    // Agrupa por dia (se >1 dia) ou por hora (se mesmo dia) para manter o gráfico legível
    const bucketMap = new Map<string, DefectsTimelinePoint>();
    for (const r of chronological) {
      const d = new Date(r.analyzedAt);
      if (Number.isNaN(d.getTime())) continue;
      const key =
        distinctDays.size > 1
          ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
          : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}`;
      const label =
        distinctDays.size > 1
          ? d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
          : `${String(d.getHours()).padStart(2, "0")}h`;
      const fullLabel =
        distinctDays.size > 1
          ? d.toLocaleDateString("pt-BR")
          : `${d.toLocaleDateString("pt-BR")} às ${String(d.getHours()).padStart(2, "0")}h`;

      const existing = bucketMap.get(key);
      if (existing) {
        existing.defects += r.defectCount;
        existing.readings += 1;
        existing.failedReadings += r.result === "fail" ? 1 : 0;
      } else {
        bucketMap.set(key, {
          id: key,
          label,
          fullLabel,
          defects: r.defectCount,
          readings: 1,
          failedReadings: r.result === "fail" ? 1 : 0,
        });
      }
    }
    timeline = Array.from(bucketMap.values()).slice(-16);
  }

  // 4. Evidências visuais (recortes JPEG salvos)
  const seenFiles = new Set<string>();
  const evidences: DefectEvidenceItem[] = [];
  for (const reading of normalized) {
    for (const snap of reading.defectSnapshots) {
      if (seenFiles.has(snap.filename)) continue;
      seenFiles.add(snap.filename);
      evidences.push({
        ...snap,
        batchCode: reading.batchCode,
        referenceCode: reading.referenceCode,
        analyzedAt: reading.analyzedAt,
        isPatterned: reading.isPatterned,
      });
    }
  }

  // 5. Histórico agrupado por lote (1 linha por lote, leituras expansíveis)
  const batchMap = new Map<string, NormalizedReading[]>();
  for (const reading of normalized) {
    const list = batchMap.get(reading.batchCode);
    if (list) {
      list.push(reading);
    } else {
      batchMap.set(reading.batchCode, [reading]);
    }
  }

  const batches: GroupedBatchItem[] = Array.from(batchMap.entries())
    .map(([batchCode, items]) => {
      const sortedItems = [...items].sort(
        (a, b) =>
          new Date(b.analyzedAt).getTime() - new Date(a.analyzedAt).getTime(),
      );
      const approved = sortedItems.filter((i) => i.result === "ok").length;
      const rejected = sortedItems.length - approved;
      const defects = sortedItems.reduce((s, i) => s + i.defectCount, 0);
      const batchDeltas = sortedItems
        .map((i) => i.deltaEMeasured)
        .filter((v): v is number => v !== null);
      const batchAvgDeltaE =
        batchDeltas.length === 0
          ? null
          : Number(
              (
                batchDeltas.reduce((s, v) => s + v, 0) / batchDeltas.length
              ).toFixed(2),
            );
      const batchMaxDeltaE =
        batchDeltas.length === 0
          ? null
          : Number(Math.max(...batchDeltas).toFixed(2));

      const hasPatterned = sortedItems.some((i) => i.isPatterned);
      const hasPlain = sortedItems.some((i) => !i.isPatterned);
      const fabricKind: GroupedBatchItem["fabricKind"] =
        hasPatterned && hasPlain
          ? "mixed"
          : hasPatterned
            ? "patterned"
            : "plain";

      return {
        batchCode,
        totalReadings: sortedItems.length,
        approvedReadings: approved,
        rejectedReadings: rejected,
        totalDefects: defects,
        avgDeltaE: batchAvgDeltaE,
        maxDeltaE: batchMaxDeltaE,
        fabricKind,
        firstAnalyzedAt: sortedItems[sortedItems.length - 1]?.analyzedAt ?? "",
        lastAnalyzedAt: sortedItems[0]?.analyzedAt ?? "",
        readings: sortedItems,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.lastAnalyzedAt).getTime() -
        new Date(a.lastAnalyzedAt).getTime(),
    );

  return {
    totalReadings,
    totalBatches: batches.length,
    approvedReadings,
    rejectedReadings,
    approvalRate,
    rejectionRate,
    plainReadings,
    patternedReadings,
    totalDefects,
    plainDefects,
    patternedDefects,
    avgDefectsPerReading,
    avgDeltaE,
    maxDeltaE,
    deltaEReadingCount: deltaEValues.length,
    avgProcessingTimeMs,
    observedDeltaEThreshold,
    observedRequiredPrecision,
    failureCauses,
    totalFailureCauseOccurrences,
    defectTypes,
    timeline,
    evidences,
    batches,
  };
};

const escapeCsvField = (value: unknown): string => {
  const str = value === null || value === undefined ? "" : String(value);
  if (str.includes(";") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const exportInspectionReportCsv = (
  records: AnalysisRecord[],
  operatorName: string,
) => {
  const headers = [
    "Data/Hora",
    "Operador",
    "Lote",
    "Codigo_Leitura",
    "Tipo_Tecido",
    "Metodo",
    "Resultado",
    "Defeitos",
    "DeltaE_Medido",
    "DeltaE_Limite",
    "Precisao_%",
    "Precisao_Minima_%",
    "Tempo_ms",
    "Categorias_Falha",
    "Detalhe_Falha",
  ];

  const rows = records.map((record) => {
    const patterned = isRecordPatterned(record);
    const categories = classifyFailureCategories(record)
      .map((cat) => FAILURE_CATEGORY_LABELS[cat])
      .join(" | ");
    const analyzedDate = new Date(record.analyzed_at);
    const formattedDate = Number.isNaN(analyzedDate.getTime())
      ? record.analyzed_at
      : analyzedDate.toLocaleString("pt-BR");

    return [
      formattedDate,
      operatorName,
      getRecordBatchCode(record),
      record.reference_code,
      patterned ? "Tecido Detalhado" : "Tecido Liso",
      record.comparison_method ||
        (patterned ? "ANOMALIB_PATCHCORE" : "CIEDE2000"),
      record.result === "ok" ? "Aprovada" : "Reprovada",
      Math.max(0, Number(record.defect_count ?? 0)),
      !patterned && record.delta_e_measured != null
        ? Number(record.delta_e_measured).toFixed(2)
        : "",
      record.delta_e_threshold ?? "",
      record.precision_percent != null
        ? Number(record.precision_percent).toFixed(1)
        : "",
      record.required_precision_percent != null
        ? Number(record.required_precision_percent).toFixed(0)
        : "",
      record.processing_time_ms ?? "",
      categories,
      record.failure_reason ?? "",
    ]
      .map(escapeCsvField)
      .join(";");
  });

  // BOM UTF-8 para abrir corretamente com acentos no Excel em PT-BR
  const csvContent = "\uFEFF" + [headers.join(";"), ...rows].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute("download", `relatorio-inspecao-${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
