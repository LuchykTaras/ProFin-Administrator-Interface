
export const SHIFT_REPORT_SUBMISSION_VERSION =
  "PROFIN_SHIFT_REPORT_SUBMISSION_V1_2026" as const;

export const SHIFT_REPORT_METRIC_KEYS = [
  "dailyReceipts",
  "uniqueClients",
  "paidConsultations",
  "vaccinesSold",
  "vaccinesAdministered",
  "packagesSold",
  "newClients"
] as const;

import {
  SHIFT_ALL_ACCOUNTS
} from "@/lib/contracts/shift-account-schema";

export const SHIFT_REPORT_ACCOUNT_KEYS =
  SHIFT_ALL_ACCOUNTS;

export type ShiftReportMetricKey =
  (typeof SHIFT_REPORT_METRIC_KEYS)[number];

export type ShiftReportAccountKey =
  (typeof SHIFT_REPORT_ACCOUNT_KEYS)[number];

export type ShiftReportMetricInput = {
  actual: number;
  comment?: string | null;
};

export type ShiftReportAccountInput = {
  actualEnd: number | null;
  comment?: string | null;
};

export type ShiftReportSubmissionDraft = {
  date: string;
  adminFullName: string;
  revision: string;

  metrics: Record<
    ShiftReportMetricKey,
    ShiftReportMetricInput
  >;

  accounts: Partial<Record<
  ShiftReportAccountKey,
  ShiftReportAccountInput
>>;

confirmInitialBalances?: boolean;

initialBalances?: Partial<Record<
  ShiftReportAccountKey,
  number
>>;

  comment?: string | null;
};

export type ShiftReportTrustedSubmission =
  ShiftReportSubmissionDraft & {
    requestId: string;
  };
