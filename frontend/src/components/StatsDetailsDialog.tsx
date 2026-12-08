"use client";

import { useMemo, useState } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { AnalysisRecord } from "@/hooks/useDashboardData";
import { ApprovalVerdictBar } from "@/components/inspection-report/ApprovalVerdictBar";
import { CauseBreakdown } from "@/components/inspection-report/CauseBreakdown";
import { DefectEvidenceGallery } from "@/components/inspection-report/DefectEvidenceGallery";
import { InspectionHistory } from "@/components/inspection-report/InspectionHistory";
import { ReportHeader } from "@/components/inspection-report/ReportHeader";
import { SummaryCards } from "@/components/inspection-report/SummaryCards";
import {
  computeInspectionReport,
  exportInspectionReportCsv,
  filterAnalysisRecords,
  getRecordBatchCode,
  type InspectionReportFilters,
  type ReportInspectionParams,
  type ReportOperatorInfo,
} from "@/components/inspection-report/types";

export interface StatsDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  records: AnalysisRecord[];
  operator?: ReportOperatorInfo;
  inspectionParams?: ReportInspectionParams;
}

const initialFilters: InspectionReportFilters = {
  period: "all",
  customStart: "",
  customEnd: "",
  batchCode: "",
  fabricType: "all",
};

export const StatsDetailsDialog = ({
  open,
  onOpenChange,
  records,
  operator = { name: "Operador" },
  inspectionParams = {},
}: StatsDetailsDialogProps) => {
  const [filters, setFilters] = useState<InspectionReportFilters>(initialFilters);

  const availableBatches = useMemo(() => {
    const unique = new Set<string>();
    for (const record of records) {
      unique.add(getRecordBatchCode(record));
    }
    return Array.from(unique);
  }, [records]);

  const filteredRecords = useMemo(
    () => filterAnalysisRecords(records, filters),
    [records, filters],
  );

  const report = useMemo(
    () => computeInspectionReport(filteredRecords),
    [filteredRecords],
  );

  const handlePrint = () => {
    window.print();
  };

  const handleExportCsv = () => {
    exportInspectionReportCsv(filteredRecords, operator.name);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-report-print
        className="max-w-5xl max-h-[90vh] overflow-y-auto border-stone-200 bg-white text-stone-900 p-5 sm:p-6"
      >
        {/* 1. Cabeçalho, Parâmetros e Filtros */}
        <ReportHeader
          operator={operator}
          filters={filters}
          onFiltersChange={setFilters}
          availableBatches={availableBatches}
          params={inspectionParams}
          observedDeltaEThreshold={report.observedDeltaEThreshold}
          observedRequiredPrecision={report.observedRequiredPrecision}
          hasRecords={filteredRecords.length > 0}
          onExportCsv={handleExportCsv}
          onPrint={handlePrint}
        />

        <div className="mt-5 space-y-6">
          {/* 2. Veredito Geral + Barra Única de Taxa de Aprovação */}
          <ApprovalVerdictBar
            totalReadings={report.totalReadings}
            totalBatches={report.totalBatches}
            approvedReadings={report.approvedReadings}
            rejectedReadings={report.rejectedReadings}
            approvalRate={report.approvalRate}
            rejectionRate={report.rejectionRate}
          />

          {/* 3. Indicadores Principais */}
          <SummaryCards
            totalReadings={report.totalReadings}
            totalBatches={report.totalBatches}
            plainReadings={report.plainReadings}
            patternedReadings={report.patternedReadings}
            totalDefects={report.totalDefects}
            plainDefects={report.plainDefects}
            patternedDefects={report.patternedDefects}
            avgDefectsPerReading={report.avgDefectsPerReading}
            avgDeltaE={report.avgDeltaE}
            maxDeltaE={report.maxDeltaE}
            deltaEReadingCount={report.deltaEReadingCount}
            deltaEThreshold={
              report.observedDeltaEThreshold ?? inspectionParams.deltaE ?? null
            }
            avgProcessingTimeMs={report.avgProcessingTimeMs}
          />

          {/* 4. Causas Agrupadas, Quebra por Tipo de Defeito (YOLO) e Evolução Temporal */}
          <CauseBreakdown
            failureCauses={report.failureCauses}
            totalFailureCauseOccurrences={report.totalFailureCauseOccurrences}
            rejectedReadings={report.rejectedReadings}
            defectTypes={report.defectTypes}
            timeline={report.timeline}
          />

          {/* 5. Evidências Visuais (Miniaturas dos Frames com Defeito) */}
          <DefectEvidenceGallery evidences={report.evidences} />

          {/* 6. Histórico Agrupado por Lote */}
          <InspectionHistory batches={report.batches} />
        </div>
      </DialogContent>
    </Dialog>
  );
};
