"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@/lib/api-client";

export type DefectSnapshot = {
  filename: string;
  url: string;
  label: string;
  confidence: number | null;
  area: number | null;
  captured_at: string;
};

export type AnalysisRecord = {
  id?: string;
  operator_user_id: string;
  reference_code: string;
  tissue_type: string;
  tissue_batch_code?: string | null;
  analysis_type?: string | null;
  result: "ok" | "fail";
  failure_reason: string | null;
  processing_time_ms: number;
  analyzed_at: string;
  delta_e_measured?: number | string | null;
  delta_e_threshold?: number | string | null;
  precision_percent?: number | string | null;
  required_precision_percent?: number | string | null;
  reference_color_hex?: string | null;
  measured_color_hex?: string | null;
  defect_count?: number | null;
  is_patterned?: boolean | null;
  comparison_method?: string | null;
  defect_breakdown?: Record<string, number> | null;
  defect_snapshots?: DefectSnapshot[] | null;
};

type ProfileSummary = {
  user_id: string;
  display_name: string | null;
  employee_code: string | null;
  shift: string | null;
  job_title: string | null;
  active: boolean;
};

type UserRoleRow = {
  user_id: string;
  role: "operador" | "gestor";
};

export type OperatorDashboardStats = {
  totalVerified: number;
  totalSuccess: number;
  totalFailure: number;
  totalDefects: number;
  patternedVerified: number;
  patternedDefects: number;
  plainVerified: number;
  plainDefects: number;
  successRate: number;
  failureRate: number;
  averageTimeMs: number;
  recentAnalyses: Array<{
    id: string;
    type: string;
    result: "ok" | "fail";
    analyzedAt: string;
    defectCount: number;
    isPatterned: boolean;
    failureReason: string | null;
  }>;
  errorBreakdown: Array<{
    label: string;
    count: number;
    percentage: number;
  }>;
};

export type ManagerEmployeeRow = {
  id: string;
  userId: string;
  name: string;
  role: string;
  active: boolean;
  verified: number;
  success: number;
  failure: number;
  totalDefects: number;
  patternedVerified: number;
  patternedDefects: number;
  avgTime: string;
  avgTimeMs: number;
  shift: string;
  recentAnalyses: Array<{
    id: string;
    type: string;
    result: "ok" | "fail";
    analyzedAt: string;
    defectCount: number;
    isPatterned: boolean;
    failureReason: string | null;
  }>;
  errorBreakdown: Array<{
    label: string;
    percentage: number;
  }>;
};

export type GlobalReportPeriod =
  | "daily"
  | "weekly"
  | "monthly"
  | "semester"
  | "yearly"
  | "custom";
export type ManagerPerformancePeriod = Exclude<GlobalReportPeriod, "custom">;

export type ManagerDailyStats = {
  activeEmployeesToday: number;
  totalVerified: number;
  totalSuccess: number;
  totalFailure: number;
  totalDefects: number;
  patternedDefects: number;
  successRate: number;
  failureRate: number;
};

export type GlobalReportCustomRange = {
  startDate: string;
  endDate: string;
};

export type GlobalReportStats = {
  verified: number;
  success: number;
  failure: number;
  totalDefects: number;
  patternedVerified: number;
  patternedDefects: number;
  plainVerified: number;
  plainDefects: number;
  avgTime: string;
  employeePerformance: Array<{
    userId: string;
    id: string;
    name: string;
    role: string;
    shift: string;
    verified: number;
    success: number;
    failure: number;
    totalDefects: number;
    patternedDefects: number;
    avgTime: string;
  }>;
  errorBreakdown: Array<{
    label: string;
    percentage: number;
  }>;
};

const formatMsToSecondsLabel = (ms: number) =>
  `${(ms / 1000).toFixed(1).replace(".", ",")}s`;

const createLocalDateFromInput = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
};

const getDateRangeByPeriod = (
  period: GlobalReportPeriod,
  customRange?: GlobalReportCustomRange,
) => {
  if (period === "custom") {
    if (!customRange?.startDate || !customRange.endDate) {
      return null;
    }

    const start = createLocalDateFromInput(customRange.startDate);
    const end = createLocalDateFromInput(customRange.endDate);

    if (end < start) {
      return null;
    }

    end.setDate(end.getDate() + 1);

    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDay();

  if (period === "daily") {
    return {
      startDate: new Date(year, month, now.getDate()).toISOString(),
      endDate: new Date(year, month, now.getDate() + 1).toISOString(),
    };
  }

  if (period === "weekly") {
    const start = new Date(year, month, now.getDate());
    const daysSinceMonday = day === 0 ? 6 : day - 1;
    start.setDate(start.getDate() - daysSinceMonday);

    const end = new Date(start);
    end.setDate(start.getDate() + 7);

    return {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    };
  }

  if (period === "monthly") {
    return {
      startDate: new Date(year, month, 1).toISOString(),
      endDate: new Date(year, month + 1, 1).toISOString(),
    };
  }

  if (period === "semester") {
    const semesterStartMonth = month < 6 ? 0 : 6;

    return {
      startDate: new Date(year, semesterStartMonth, 1).toISOString(),
      endDate: new Date(year, semesterStartMonth + 6, 1).toISOString(),
    };
  }

  return {
    startDate: new Date(year, 0, 1).toISOString(),
    endDate: new Date(year + 1, 0, 1).toISOString(),
  };
};

export type FailureCategoryKey =
  | "delta_e"
  | "physical_defects"
  | "precision"
  | "anomalib";

export const FAILURE_CATEGORY_LABELS: Record<FailureCategoryKey, string> = {
  delta_e: "Cor fora da tolerância (ΔE)",
  physical_defects: "Falhas físicas (OpenCV)",
  precision: "Precisão abaixo do mínimo configurado",
  anomalib: "Anomalia (Anomalib)",
};

const toFiniteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export const classifyFailureCategories = (
  record: AnalysisRecord,
): FailureCategoryKey[] => {
  if (record.result !== "fail") {
    return [];
  }

  const categories = new Set<FailureCategoryKey>();
  const reasonNorm = (record.failure_reason ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const isPatterned =
    Boolean(record.is_patterned) ||
    record.comparison_method === "ANOMALIB_PATCHCORE" ||
    reasonNorm.includes("anomalib") ||
    reasonNorm.includes("detalhado") ||
    reasonNorm.includes("anomalia");

  if (isPatterned) {
    categories.add("anomalib");
    return Array.from(categories);
  }

  const deltaMeasured = toFiniteNumber(record.delta_e_measured);
  const deltaThreshold = toFiniteNumber(record.delta_e_threshold);
  const precision = toFiniteNumber(record.precision_percent);
  const requiredPrecision = toFiniteNumber(record.required_precision_percent);
  const defects = Math.max(0, Number(record.defect_count ?? 0));

  if (
    (deltaMeasured !== null &&
      deltaThreshold !== null &&
      deltaMeasured > deltaThreshold) ||
    reasonNorm.includes("divergencia") ||
    reasonNorm.includes("delta") ||
    reasonNorm.includes("δe") ||
    reasonNorm.includes("cor")
  ) {
    categories.add("delta_e");
  }

  if (
    (precision !== null &&
      requiredPrecision !== null &&
      precision < requiredPrecision) ||
    reasonNorm.includes("precisao")
  ) {
    categories.add("precision");
  }

  if (
    defects > 0 ||
    reasonNorm.includes("falha") ||
    reasonNorm.includes("defeito") ||
    reasonNorm.includes("fisic")
  ) {
    categories.add("physical_defects");
  }

  // Fallback seguro para registros legados sem métricas numéricas ou motivo detalhado
  if (categories.size === 0) {
    categories.add("delta_e");
  }

  return Array.from(categories);
};

const buildErrorBreakdown = (records: AnalysisRecord[]) => {
  const failed = records.filter((record) => record.result === "fail");
  if (failed.length === 0) {
    return [] as Array<{
      key: FailureCategoryKey;
      label: string;
      count: number;
      percentage: number;
    }>;
  }

  const counts: Record<FailureCategoryKey, number> = {
    delta_e: 0,
    physical_defects: 0,
    precision: 0,
    anomalib: 0,
  };

  for (const item of failed) {
    const categories = classifyFailureCategories(item);
    for (const cat of categories) {
      counts[cat] += 1;
    }
  }

  const totalOccurrences = Object.values(counts).reduce((sum, n) => sum + n, 0);
  if (totalOccurrences === 0) {
    return [];
  }

  return (Object.keys(counts) as FailureCategoryKey[])
    .filter((key) => counts[key] > 0)
    .map((key) => ({
      key,
      label: FAILURE_CATEGORY_LABELS[key],
      count: counts[key],
      percentage: Number(((counts[key] / totalOccurrences) * 100).toFixed(1)),
    }))
    .sort((a, b) => b.count - a.count);
};

const filterRecordsByRange = (
  records: AnalysisRecord[],
  range: { startDate: string; endDate: string } | null,
) => {
  if (!range) {
    return records;
  }

  const start = new Date(range.startDate).getTime();
  const end = new Date(range.endDate).getTime();

  return records.filter((record) => {
    const analyzedAt = new Date(record.analyzed_at).getTime();
    return analyzedAt >= start && analyzedAt < end;
  });
};

export const useOperatorDashboardData = (userId: string | null | undefined) => {
  const query = useQuery({
    queryKey: ["operator-dashboard", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const response = await fetchJson<{ data: AnalysisRecord[] }>(
        `/api/analysis?userId=${encodeURIComponent(userId ?? "")}`,
      );
      return response.data ?? [];
    },
  });

  const stats = useMemo<OperatorDashboardStats>(() => {
    const records = query.data ?? [];
    const totalVerified = records.length;
    const totalSuccess = records.filter(
      (record) => record.result === "ok",
    ).length;
    const totalFailure = totalVerified - totalSuccess;
    const totalDefects = records.reduce(
      (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
      0,
    );
    const patternedRecords = records.filter((record) => Boolean(record.is_patterned));
    const patternedVerified = patternedRecords.length;
    const patternedDefects = patternedRecords.reduce(
      (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
      0,
    );
    const plainVerified = totalVerified - patternedVerified;
    const plainDefects = totalDefects - patternedDefects;

    const successRate =
      totalVerified === 0
        ? 0
        : Number(((totalSuccess / totalVerified) * 100).toFixed(1));
    const failureRate =
      totalVerified === 0
        ? 0
        : Number(((totalFailure / totalVerified) * 100).toFixed(1));

    const averageTimeMs =
      totalVerified === 0
        ? 0
        : Math.round(
            records.reduce(
              (sum, record) => sum + record.processing_time_ms,
              0,
            ) / totalVerified,
          );

    const recentAnalyses = records.slice(0, 6).map((record) => ({
      id: record.reference_code,
      type: record.tissue_type,
      result: record.result,
      analyzedAt: record.analyzed_at,
      defectCount: Math.max(0, Number(record.defect_count ?? 0)),
      isPatterned: Boolean(record.is_patterned),
      failureReason: record.failure_reason ?? null,
    }));

    return {
      totalVerified,
      totalSuccess,
      totalFailure,
      totalDefects,
      patternedVerified,
      patternedDefects,
      plainVerified,
      plainDefects,
      successRate,
      failureRate,
      averageTimeMs,
      recentAnalyses,
      errorBreakdown: buildErrorBreakdown(records),
    };
  }, [query.data]);

  return {
    ...query,
    records: query.data ?? [],
    stats,
    formatMsToSecondsLabel,
  };
};

const emptyGlobalReportStats: GlobalReportStats = {
  verified: 0,
  success: 0,
  failure: 0,
  totalDefects: 0,
  patternedVerified: 0,
  patternedDefects: 0,
  plainVerified: 0,
  plainDefects: 0,
  avgTime: formatMsToSecondsLabel(0),
  employeePerformance: [],
  errorBreakdown: [],
};

export const useGlobalReportData = (
  period: GlobalReportPeriod,
  customRange?: GlobalReportCustomRange,
) => {
  const customStartDate = customRange?.startDate;
  const customEndDate = customRange?.endDate;
  const dateRange = useMemo(
    () =>
      getDateRangeByPeriod(
        period,
        customStartDate && customEndDate
          ? { startDate: customStartDate, endDate: customEndDate }
          : undefined,
      ),
    [customEndDate, customStartDate, period],
  );
  const query = useQuery({
    queryKey: ["global-report", period, customStartDate, customEndDate],
    enabled: Boolean(dateRange),
    queryFn: async () => {
      if (!dateRange) {
        return [] as AnalysisRecord[];
      }

      const response = await fetchJson<{ data: AnalysisRecord[] }>(
        `/api/analysis?start=${encodeURIComponent(dateRange.startDate)}&end=${encodeURIComponent(
          dateRange.endDate,
        )}`,
      );
      return response.data ?? [];
    },
  });

  const profilesQuery = useQuery({
    queryKey: ["global-report", "profiles"],
    queryFn: async () => {
      const response = await fetchJson<{ data: ProfileSummary[] }>(
        `/api/profiles`,
      );
      return response.data ?? [];
    },
  });

  const stats = useMemo<GlobalReportStats>(() => {
    if (!dateRange) {
      return emptyGlobalReportStats;
    }

    const records = query.data ?? [];
    const profiles = profilesQuery.data ?? [];
    const profileByUserId = new Map(
      profiles.map((profile) => [profile.user_id, profile]),
    );
    const verified = records.length;
    const success = records.filter((record) => record.result === "ok").length;
    const failure = verified - success;
    const totalDefects = records.reduce(
      (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
      0,
    );
    const patternedRecords = records.filter((record) => Boolean(record.is_patterned));
    const patternedVerified = patternedRecords.length;
    const patternedDefects = patternedRecords.reduce(
      (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
      0,
    );
    const plainVerified = verified - patternedVerified;
    const plainDefects = totalDefects - patternedDefects;

    const averageTimeMs =
      verified === 0
        ? 0
        : Math.round(
            records.reduce(
              (sum, record) => sum + record.processing_time_ms,
              0,
            ) / verified,
          );
    const groupedRecords = records.reduce<Record<string, AnalysisRecord[]>>(
      (acc, item) => {
        if (!acc[item.operator_user_id]) {
          acc[item.operator_user_id] = [];
        }
        acc[item.operator_user_id].push(item);
        return acc;
      },
      {},
    );
    const employeePerformance = Object.entries(groupedRecords)
      .map(([userId, items]) => {
        const profile = profileByUserId.get(userId);
        const employeeVerified = items.length;
        const employeeSuccess = items.filter(
          (item) => item.result === "ok",
        ).length;
        const employeeFailure = employeeVerified - employeeSuccess;
        const employeeTotalDefects = items.reduce(
          (sum, item) => sum + Math.max(0, Number(item.defect_count ?? 0)),
          0,
        );
        const employeePatternedDefects = items
          .filter((item) => Boolean(item.is_patterned))
          .reduce(
            (sum, item) => sum + Math.max(0, Number(item.defect_count ?? 0)),
            0,
          );
        const employeeAvgTimeMs =
          employeeVerified === 0
            ? 0
            : Math.round(
                items.reduce((sum, item) => sum + item.processing_time_ms, 0) /
                  employeeVerified,
              );

        return {
          userId,
          id: profile?.employee_code ?? userId.slice(0, 8).toUpperCase(),
          name: profile?.display_name ?? "Sem nome",
          role: profile?.job_title ?? "Funcionario",
          shift: profile?.shift ?? "Nao informado",
          verified: employeeVerified,
          success: employeeSuccess,
          failure: employeeFailure,
          totalDefects: employeeTotalDefects,
          patternedDefects: employeePatternedDefects,
          avgTime: formatMsToSecondsLabel(employeeAvgTimeMs),
        };
      })
      .sort((a, b) => b.verified - a.verified);

    return {
      verified,
      success,
      failure,
      totalDefects,
      patternedVerified,
      patternedDefects,
      plainVerified,
      plainDefects,
      avgTime: formatMsToSecondsLabel(averageTimeMs),
      employeePerformance,
      errorBreakdown: buildErrorBreakdown(records).map((entry) => ({
        label: entry.label,
        percentage: entry.percentage,
      })),
    };
  }, [dateRange, profilesQuery.data, query.data]);

  return {
    ...query,
    isError: query.isError || profilesQuery.isError,
    isLoading: query.isLoading || profilesQuery.isLoading,
    stats,
  };
};

export const useManagerDashboardData = (options?: {
  includeManagers?: boolean;
  includeInactive?: boolean;
  period?: ManagerPerformancePeriod;
}) => {
  const period = options?.period ?? "daily";
  const periodRange = useMemo(() => getDateRangeByPeriod(period), [period]);
  const dailyRange = useMemo(() => getDateRangeByPeriod("daily"), []);
  const analysesQuery = useQuery({
    queryKey: ["manager-dashboard", "analyses"],
    queryFn: async () => {
      const response = await fetchJson<{ data: AnalysisRecord[] }>(
        "/api/analysis",
      );
      return response.data ?? [];
    },
  });

  const profilesQuery = useQuery({
    queryKey: ["manager-dashboard", "profiles"],
    queryFn: async () => {
      const response = await fetchJson<{ data: ProfileSummary[] }>(
        `/api/profiles`,
      );
      return response.data ?? [];
    },
  });

  const rolesQuery = useQuery({
    queryKey: ["manager-dashboard", "roles"],
    queryFn: async () => {
      const response = await fetchJson<{ data: UserRoleRow[] }>(
        `/api/roles`,
      );
      return response.data ?? [];
    },
  });

  const employees = useMemo<ManagerEmployeeRow[]>(() => {
    const profiles = profilesQuery.data ?? [];
    const records = filterRecordsByRange(analysesQuery.data ?? [], periodRange);
    const roles = rolesQuery.data ?? [];
    const visibleRoles = options?.includeManagers
      ? roles
      : roles.filter((item) => item.role !== "gestor");
    const visibleUserIds = new Set(visibleRoles.map((item) => item.user_id));
    const roleByUserId = new Map(
      roles.map((item) => [item.user_id, item.role]),
    );

    const groupedRecords = records.reduce<Record<string, AnalysisRecord[]>>(
      (acc, item) => {
        if (!acc[item.operator_user_id]) {
          acc[item.operator_user_id] = [];
        }
        acc[item.operator_user_id].push(item);
        return acc;
      },
      {},
    );

    return profiles
      .filter(
        (profile) =>
          visibleUserIds.has(profile.user_id) &&
          (options?.includeInactive ? true : profile.active),
      )
      .map((profile) => {
        const appRole = roleByUserId.get(profile.user_id);
        const items = groupedRecords[profile.user_id] ?? [];
        const verified = items.length;
        const success = items.filter((item) => item.result === "ok").length;
        const failure = verified - success;
        const totalDefects = items.reduce(
          (sum, item) => sum + Math.max(0, Number(item.defect_count ?? 0)),
          0,
        );
        const patternedItems = items.filter((item) => Boolean(item.is_patterned));
        const patternedVerified = patternedItems.length;
        const patternedDefects = patternedItems.reduce(
          (sum, item) => sum + Math.max(0, Number(item.defect_count ?? 0)),
          0,
        );
        const avgTimeMs =
          verified === 0
            ? 0
            : Math.round(
                items.reduce((sum, item) => sum + item.processing_time_ms, 0) /
                  verified,
              );

        const recentAnalyses = items.slice(0, 5).map((item) => ({
          id: item.reference_code,
          type: item.tissue_type,
          result: item.result,
          analyzedAt: item.analyzed_at,
          defectCount: Math.max(0, Number(item.defect_count ?? 0)),
          isPatterned: Boolean(item.is_patterned),
          failureReason: item.failure_reason ?? null,
        }));

        const errorBreakdown = buildErrorBreakdown(items).map((entry) => ({
          label: entry.label,
          percentage: entry.percentage,
        }));

        return {
          id:
            profile.employee_code ?? profile.user_id.slice(0, 8).toUpperCase(),
          userId: profile.user_id,
          name: profile.display_name ?? "Sem nome",
          role:
            profile.job_title ??
            (appRole === "gestor" ? "Gestor" : "Funcionario (Operador)"),
          active: profile.active,
          verified,
          success,
          failure,
          totalDefects,
          patternedVerified,
          patternedDefects,
          avgTime: formatMsToSecondsLabel(avgTimeMs),
          avgTimeMs,
          shift: profile.shift ?? "Não informado",
          recentAnalyses,
          errorBreakdown,
        };
      })
      .sort((a, b) => b.verified - a.verified);
  }, [
    options?.includeManagers,
    options?.includeInactive,
    periodRange,
    profilesQuery.data,
    analysesQuery.data,
    rolesQuery.data,
  ]);

  const dailyStats = useMemo<ManagerDailyStats>(() => {
    const profiles = profilesQuery.data ?? [];
    const records = filterRecordsByRange(analysesQuery.data ?? [], dailyRange);
    const roles = rolesQuery.data ?? [];
    const visibleRoles = options?.includeManagers
      ? roles
      : roles.filter((item) => item.role !== "gestor");
    const visibleUserIds = new Set(visibleRoles.map((item) => item.user_id));
    const activeUserIds = new Set(
      profiles
        .filter(
          (profile) => profile.active && visibleUserIds.has(profile.user_id),
        )
        .map((profile) => profile.user_id),
    );
    const activeRecords = records.filter((record) =>
      activeUserIds.has(record.operator_user_id),
    );
    const totalVerified = activeRecords.length;
    const totalSuccess = activeRecords.filter(
      (record) => record.result === "ok",
    ).length;
    const totalFailure = totalVerified - totalSuccess;
    const totalDefects = activeRecords.reduce(
      (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
      0,
    );
    const patternedDefects = activeRecords
      .filter((record) => Boolean(record.is_patterned))
      .reduce(
        (sum, record) => sum + Math.max(0, Number(record.defect_count ?? 0)),
        0,
      );

    return {
      activeEmployeesToday: activeUserIds.size,
      totalVerified,
      totalSuccess,
      totalFailure,
      totalDefects,
      patternedDefects,
      successRate:
        totalVerified === 0
          ? 0
          : Number(((totalSuccess / totalVerified) * 100).toFixed(1)),
      failureRate:
        totalVerified === 0
          ? 0
          : Number(((totalFailure / totalVerified) * 100).toFixed(1)),
    };
  }, [
    analysesQuery.data,
    dailyRange,
    options?.includeManagers,
    profilesQuery.data,
    rolesQuery.data,
  ]);

  const loading =
    analysesQuery.isLoading || profilesQuery.isLoading || rolesQuery.isLoading;
  const isError =
    analysesQuery.isError || profilesQuery.isError || rolesQuery.isError;
  const error = analysesQuery.error ?? profilesQuery.error ?? rolesQuery.error;
  const refresh = async () => {
    await Promise.all([
      analysesQuery.refetch(),
      profilesQuery.refetch(),
      rolesQuery.refetch(),
    ]);
  };

  return {
    employees,
    dailyStats,
    loading,
    isError,
    error,
    refresh,
  };
};
