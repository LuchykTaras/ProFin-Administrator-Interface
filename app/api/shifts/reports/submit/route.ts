import {
  shiftAccountsForDate
} from "@/lib/contracts/shift-account-schema";

import {
  parseOfficialShiftSubmission,
  ShiftContractError
} from "@/lib/contracts/shift-official-submit";

import {
  apiFromError,
  apiOk,
  getRequestId
} from "@/lib/server/api";

import { AppError } from "@/lib/server/errors";
import { assertPermission } from "@/lib/server/rbac";
import { requireSessionContext } from "@/lib/server/session";

import type {
  SessionContext
} from "@/lib/server/session";

import {
  requireR3BabReportIdentity
} from "@/lib/server/r3-bab-identity";

import {
  requireShiftReportProof
} from "@/lib/server/r3-shift-google-proof";

import {
  callAppsScriptAdapter
} from "@/lib/server/apps-script-transport";

import {
  isShiftReportIdForDate
} from "@/lib/contracts/shift-report-ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reject(
  status: number,
  code: string,
  userMessage: string
): never {
  throw new AppError({
    status,
    code,
    userMessage,
    retryable: false
  });
}

function noStore<T extends Response>(
  response: T
): T {
  response.headers.set(
    "Cache-Control",
    "private, no-store"
  );

  response.headers.set(
    "Referrer-Policy",
    "no-referrer"
  );

  return response;
}

function assertAccess(
  context: SessionContext
): void {
  assertPermission(context, "shift:close");

  if (
    context.role !== "OWNER" &&
    context.role !== "SENIOR_ADMIN"
  ) {
    reject(
      403,
      "SHIFT_REPORT_ROLE_FORBIDDEN",
      "Недостатньо прав для подання."
    );
  }
}

export async function GET(request: Request) {
  const requestId = getRequestId(request);

  try {
    const context = await requireSessionContext();

    assertAccess(context);

    const enabled =
      process.env.PROFIN_SHIFT_SUBMIT_ENABLED === "true";

    return noStore(
      apiOk(
        requestId,
        {
          version: "PROFIN_SHIFT_R3_05_04_GATEWAY_V1",
          status: enabled
            ? "SERVER_GATE_ENABLED"
            : "BLOCKED",
          submissionEnabled: enabled,
          financialWriteEnabled: null,
          legacyCloseShiftUnchanged: true
        },
        "Стан шлюзу подання.",
        "SHIFT_R3_ROUTE_READY"
      )
    );
  } catch (error) {
    return noStore(apiFromError(requestId, error));
  }
}

type WriterResponse = {
  result?: {
    ok?: boolean;
    reportId?: string;
    submittedAt?: string;
    status?: string;
    writesPerformed?: boolean;
    idempotencyReplayed?: boolean;
    archiveRows?: {
      reports?: number;
      details?: number;
      kpi?: number;
    };
  };
};

export async function POST(request: Request) {
  const requestId = getRequestId(request);

  let writerInvoked = false;

  try {
    const context = await requireSessionContext();

    assertAccess(context);

    const url = new URL(request.url);

    if (
      url.search ||
      request.headers.get("origin") !== url.origin
    ) {
      reject(
        403,
        "SHIFT_SUBMIT_CSRF_DENIED",
        "Недозволене джерело запиту."
      );
    }

    const contentType = request.headers
      .get("content-type")
      ?.split(";")[0]
      ?.trim()
      .toLowerCase();

    if (contentType !== "application/json") {
      reject(
        415,
        "SHIFT_SUBMIT_JSON_REQUIRED",
        "Потрібен JSON-запит."
      );
    }

    const idempotencyKey =
      request.headers.get("idempotency-key") || "";

    if (
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
        .test(idempotencyKey)
    ) {
      reject(
        400,
        "SHIFT_SUBMIT_IDEMPOTENCY_INVALID",
        "Некоректний ключ повторного запиту."
      );
    }

    const raw = await request.text();

    if (!raw || raw.length > 32768) {
      reject(
        400,
        "SHIFT_SUBMIT_BODY_SIZE",
        "Некоректний розмір звіту."
      );
    }

    let unknownBody: unknown;

    try {
      unknownBody = JSON.parse(raw);
    } catch {
      reject(
        400,
        "SHIFT_SUBMIT_INVALID_JSON",
        "Некоректний JSON."
      );
    }

    const report =
      parseOfficialShiftSubmission(unknownBody);

      if (
  report.confirmInitialBalances &&
  context.role !== "OWNER"
) {
  reject(
    403,
    "SHIFT_OWNER_OPENING_REQUIRED",
    "Початкові залишки підтверджує тільки власник."
  );
}

    if (
      Number(report.date.slice(0, 4)) !==
      context.activeYear
    ) {
      reject(
        409,
        "SHIFT_SUBMIT_YEAR_MISMATCH",
        "Дата не відповідає обліковому року."
      );
    }

    if (
      process.env.PROFIN_SHIFT_SUBMIT_ENABLED !==
      "true"
    ) {
      reject(
        403,
        "SHIFT_SUBMIT_DISABLED",
        "Запис фінансових звітів ще не активовано."
      );
    }

    if (
      process.env.PROFIN_R3_BAB_ACL_BRIDGE_ENABLED !==
        "true" ||
      process.env.PROFIN_R3_BAB_FINANCIAL_READ_ENABLED !==
        "true"
    ) {
      reject(
        403,
        "SHIFT_SUBMIT_BRIDGE_DISABLED",
        "Фінансовий шлюз недоступний."
      );
    }

    const identity =
  await requireR3BabReportIdentity(
    context,
    report.date
  );

const proof = await requireShiftReportProof(
  request,
  context,
  report.date,
  identity
);

const authorized =
  proof.authenticationMode === "PROFIN_SESSION"
    ? proof.sessionAuthorizationVerified === true
    : (
        proof.tokenVerifiedForRequest === true &&
        proof.googleSubjectMatched === true
      );

if (!authorized) {
  reject(
    403,
    "SHIFT_SUBMIT_IDENTITY_REQUIRED",
    "Авторизацію подання не підтверджено."
  );
}

    writerInvoked = true;

    const adapter = await callAppsScriptAdapter<
      {
        report: typeof report;
        identity: typeof identity;
      },
      WriterResponse
    >({
      requestId,
      command: "submitShiftReport",
      context,
      idempotencyKey,
      operationDate: report.date,
      payload: {
        report,
        identity
      }
    });

    const result = adapter.data?.result;

    if (
      !result ||
      result.ok !== true ||
      !isShiftReportIdForDate(
  result.reportId,
  report.date
) ||
      !result.submittedAt ||
      !["Подано", "Потребує уваги"].includes(
        result.status || ""
      ) ||
      result.archiveRows?.reports !== 1 ||
      result.archiveRows?.details !==
  shiftAccountsForDate(report.date).length ||
      result.archiveRows?.kpi !== 7 ||
      !(
        result.writesPerformed === true ||
        result.idempotencyReplayed === true
      )
    ) {
      reject(
        502,
        "SHIFT_SUBMIT_UNVERIFIED_ARCHIVE",
        "Не підтверджено запис в архіві. " +
        "Не повторюйте з іншим ключем."
      );
    }

    return noStore(
      apiOk(
        requestId,
        {
          decision: "SUBMITTED",
          authenticationMode: proof.authenticationMode,
         reportId: result.reportId,
          submittedAt: result.submittedAt,
          status: result.status,
          idempotencyReplayed:
            result.idempotencyReplayed === true,
          archiveVerified: true,
          writePerformed:
            result.writesPerformed === true
        },
        "Звіт записано до архіву.",
        "SHIFT_REPORT_SUBMITTED"
      )
    );
  
  } catch (error) {
    const normalizedError =
      error instanceof ShiftContractError
        ? new AppError({
            status: 400,
            code: "SHIFT_R3_INVALID_CONTRACT",
            userMessage: error.message,
            retryable: false
          })
        : error;

    if (
      normalizedError instanceof AppError &&
      normalizedError.code === "APPS_SCRIPT_INTERNAL_ERROR" &&
      normalizedError.message.trim() === "PFSW_WRITE_DISABLED"
    ) {
      return noStore(
        apiFromError(
          requestId,
          new AppError({
            status: 403,
            code: "SHIFT_WRITE_DISABLED",
            userMessage:
              "Запис звітів вимкнено в Apps Script.",
            retryable: false
          })
        )
      );
    }

    const failureResponse = apiFromError(
      requestId,
      normalizedError
    );

    if (
      writerInvoked &&
      failureResponse.status >= 500
    ) {
      console.error(
        "[SHIFT_SUBMIT_RECONCILIATION_REQUIRED]",
        {
          requestId,
          upstreamStatus: failureResponse.status
        }
      );

      return noStore(
        apiFromError(
          requestId,
          new AppError({
            status: 409,
            code: "SHIFT_SUBMISSION_OUTCOME_UNKNOWN",
            userMessage:
              "Фінансовий запис міг завершитися. " +
              "Не подавайте звіт повторно до звірки архіву.",
            retryable: false
          })
        )
      );
    }

    return noStore(failureResponse);
  }
}

