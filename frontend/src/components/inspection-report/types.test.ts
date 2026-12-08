import { describe, expect, it } from "vitest";
import type { AnalysisRecord } from "@/hooks/useDashboardData";
import {
  computeInspectionReport,
  filterAnalysisRecords,
  type InspectionReportFilters,
} from "./types";

const sampleRecords: AnalysisRecord[] = [
  {
    id: "r1",
    operator_user_id: "op-1",
    reference_code: "TCD-001-1",
    tissue_type: "TCD-001",
    tissue_batch_code: "TCD-001",
    result: "fail",
    failure_reason: "Divergencia ΔE (18.24) + 12 falha(s) fisica(s)",
    processing_time_ms: 1000,
    analyzed_at: "2026-12-01T10:00:00.000Z",
    delta_e_measured: 18.24,
    delta_e_threshold: 3,
    precision_percent: 63.5,
    required_precision_percent: 60,
    defect_count: 12,
    is_patterned: false,
    comparison_method: "CIEDE2000",
    defect_breakdown: { mancha: 8, furo: 4 },
    defect_snapshots: [
      {
        filename: "defect_1.jpg",
        url: "/defect-snapshots/defect_1.jpg",
        label: "mancha",
        confidence: 0.94,
        area: 520,
        captured_at: "2026-12-01T10:00:00.000Z",
      },
    ],
  },
  {
    id: "r2",
    operator_user_id: "op-1",
    reference_code: "TCD-001-2",
    tissue_type: "TCD-001",
    tissue_batch_code: "TCD-001",
    result: "fail",
    failure_reason: "Divergencia ΔE (9.40) + 2 falha(s) fisica(s)",
    processing_time_ms: 1200,
    analyzed_at: "2026-12-01T10:05:00.000Z",
    delta_e_measured: 9.4,
    delta_e_threshold: 3,
    precision_percent: 52,
    required_precision_percent: 60,
    defect_count: 2,
    is_patterned: false,
    comparison_method: "CIEDE2000",
  },
  {
    id: "r3",
    operator_user_id: "op-1",
    reference_code: "TCD-001-3",
    tissue_type: "TCD-001",
    tissue_batch_code: "TCD-001",
    result: "ok",
    failure_reason: null,
    processing_time_ms: 800,
    analyzed_at: "2026-12-01T10:10:00.000Z",
    delta_e_measured: 1.4,
    delta_e_threshold: 3,
    precision_percent: 97.2,
    required_precision_percent: 60,
    defect_count: 0,
    is_patterned: false,
    comparison_method: "CIEDE2000",
  },
  {
    id: "r4",
    operator_user_id: "op-1",
    reference_code: "TCD-002-1",
    tissue_type: "TCD-002",
    tissue_batch_code: "TCD-002",
    result: "fail",
    failure_reason: "3 defeito(s) detectado(s) no tecido detalhado (Anomalib)",
    processing_time_ms: 500,
    analyzed_at: "2026-12-01T11:00:00.000Z",
    delta_e_measured: 0,
    delta_e_threshold: 2,
    precision_percent: 70,
    required_precision_percent: 70,
    defect_count: 3,
    is_patterned: true,
    comparison_method: "ANOMALIB_PATCHCORE",
    defect_breakdown: { anomalia: 3 },
  },
];

describe("computeInspectionReport", () => {
  it("groups failure causes into the 4 standardized categories instead of raw deltaE strings", () => {
    const report = computeInspectionReport(sampleRecords);
    const byKey = Object.fromEntries(
      report.failureCauses.map((c) => [c.key, c]),
    );

    expect(byKey.delta_e.count).toBe(2);
    expect(byKey.physical_defects.count).toBe(2);
    expect(byKey.precision.count).toBe(1);
    expect(byKey.anomalib.count).toBe(1);
    expect(report.totalFailureCauseOccurrences).toBe(6);
  });

  it("groups multiple readings under a single batch row", () => {
    const report = computeInspectionReport(sampleRecords);

    expect(report.totalReadings).toBe(4);
    expect(report.totalBatches).toBe(2);

    const batch1 = report.batches.find((b) => b.batchCode === "TCD-001");
    expect(batch1).toBeDefined();
    expect(batch1?.totalReadings).toBe(3);
    expect(batch1?.approvedReadings).toBe(1);
    expect(batch1?.rejectedReadings).toBe(2);
    expect(batch1?.totalDefects).toBe(14);
  });

  it("computes average/max Delta E (plain only) and average defects per reading", () => {
    const report = computeInspectionReport(sampleRecords);

    // Plain Delta E values: 18.24, 9.4, 1.4 => avg = 9.68, max = 18.24
    expect(report.avgDeltaE).toBe(9.68);
    expect(report.maxDeltaE).toBe(18.24);
    expect(report.deltaEReadingCount).toBe(3);

    // Total defects: 12 + 2 + 0 + 3 = 17 across 4 readings => 4.25
    expect(report.totalDefects).toBe(17);
    expect(report.avgDefectsPerReading).toBe(4.25);
  });

  it("extracts defect type breakdown and evidence snapshots", () => {
    const report = computeInspectionReport(sampleRecords);
    const typesByKey = Object.fromEntries(
      report.defectTypes.map((t) => [t.key, t.count]),
    );

    expect(typesByKey.mancha).toBe(8);
    expect(typesByKey.furo).toBe(4);
    expect(typesByKey.anomalia).toBe(3);
    expect(report.evidences).toHaveLength(1);
    expect(report.evidences[0].batchCode).toBe("TCD-001");
  });

  it("filters records by batch code and fabric type", () => {
    const baseFilters: InspectionReportFilters = {
      period: "all",
      customStart: "",
      customEnd: "",
      batchCode: "",
      fabricType: "patterned",
    };

    const patternedOnly = filterAnalysisRecords(sampleRecords, baseFilters);
    expect(patternedOnly).toHaveLength(1);
    expect(patternedOnly[0].id).toBe("r4");

    const batch1Only = filterAnalysisRecords(sampleRecords, {
      ...baseFilters,
      fabricType: "all",
      batchCode: "TCD-001",
    });
    expect(batch1Only).toHaveLength(3);
  });
});
