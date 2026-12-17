import {
  resolveBabSessionAuthorization
} from "@/lib/server/r3-bab-session-authorization";

import "server-only";

import { db } from "@/lib/server/db";
import { AppError } from "@/lib/server/errors";
import { resolveAppsScriptAnnualRoute } from "@/lib/server/apps-script-route";
import { assertPermission } from "@/lib/server/rbac";
import type { SessionContext } from "@/lib/server/session";

const BAB_SPREADSHEET_ID =
  "1EUffLqpIy-VOiGqIN85BaZ4dV62Sn6bz3PjzhiFrkDw";

export type R3BabVerifiedIdentity = {
  googleSub: string;
  googleEmail: string;
};

type LinkRow = R3BabVerifiedIdentity & {
  sharedSubject: boolean;
  sharedEmail: boolean;
};

export type R3BabSessionIdentity =
  NonNullable<
    Awaited<
      ReturnType<typeof resolveBabSessionAuthorization>
    >
  >;

export type R3BabReportIdentity =
  R3BabVerifiedIdentity | R3BabSessionIdentity;

export function isBabSessionIdentity(
  identity: R3BabReportIdentity
): identity is R3BabSessionIdentity {
  return (
    "authenticationMode" in identity &&
    identity.authenticationMode === "PROFIN_SESSION"
  );
}

async function assertR3BabReportRoute(
  context: SessionContext,
  date: string
): Promise<void> {
  assertPermission(context, "shift:read");
  const expectedBookId = context.locationId === "main"
    ? BAB_SPREADSHEET_ID
    : context.locationId === "alternatyva" &&
      process.env.PROFIN_ALT_SHIFT_REPORTS_ENABLED === "true"
      ? "1Xq-byiSUVSOhNB30rDGrt9WecxI9unZEMXwxvwuhPM8"
      : null;
  if (!expectedBookId || context.projectId !== "demo-project" ||
      context.activeYear !== 2026 ||
      !["OWNER", "SENIOR_ADMIN"].includes(context.role)) {
    throw new AppError({status:403, code:"R3_BAB_ROLE_OR_BRANCH_DENIED",
      userMessage:"Financial report access denied."});
  }
  const route = await resolveAppsScriptAnnualRoute(context, date);
  if (route.projectId !== context.projectId ||
      route.locationId !== context.locationId || route.year !== context.activeYear ||
      route.routeMode !== "PRODUCTION" || route.status !== "ACTIVE" ||
      route.spreadsheetId !== expectedBookId) {
    throw new AppError({status:403, code:"R3_BAB_PRODUCTION_ROUTE_DENIED",
      userMessage:"Financial report route denied."});
  }
}

async function readVerifiedGoogleIdentity(
  context: SessionContext
): Promise<R3BabVerifiedIdentity> {
  const rows = await db()`
    SELECT
      l.google_sub AS "googleSub",
      l.google_email AS "googleEmail",

      EXISTS (
        SELECT 1
        FROM public.profin_google_identity_links other
        WHERE other.project_id = l.project_id
          AND other.google_sub = l.google_sub
          AND other.user_id <> l.user_id
          AND other.revoked_at IS NULL
      ) AS "sharedSubject",

      EXISTS (
        SELECT 1
        FROM public.profin_google_identity_links other
        WHERE other.project_id = l.project_id
          AND lower(other.google_email) = lower(l.google_email)
          AND other.user_id <> l.user_id
          AND other.revoked_at IS NULL
      ) AS "sharedEmail"

    FROM public.profin_google_identity_links l

    WHERE l.project_id = ${context.projectId}
      AND l.user_id = ${context.userId}
      AND l.revoked_at IS NULL

    LIMIT 2
  `;

  const link = rows[0] as LinkRow | undefined;

if (rows.length === 0) {
  throw new AppError({
    status: 403,
    code: "R3_BAB_GOOGLE_LINK_REQUIRED",
    userMessage:
      "Прив'яжіть Google-акаунт та отримайте підтвердження власника."
  });
}

if (
  rows.length !== 1 ||
    !link ||
    link.sharedSubject !== false ||
    link.sharedEmail !== false ||
    typeof link.googleSub !== "string" ||
    !/^[A-Za-z0-9_-]{1,255}$/.test(link.googleSub) ||
    typeof link.googleEmail !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(link.googleEmail.trim()) ||
    link.googleEmail.length > 320
  ) {
    throw new AppError({
      status: 403,
      code: "R3_BAB_GOOGLE_LINK_NOT_VERIFIED",
      userMessage: "Google identity link is missing or conflicting."
    });
  }

  return {
    googleSub: link.googleSub,
    googleEmail: link.googleEmail.trim().toLowerCase()
  };
}

export async function requireR3BabVerifiedIdentity(
  context: SessionContext,
  date: string
): Promise<R3BabVerifiedIdentity> {
  await assertR3BabReportRoute(context, date);

  return readVerifiedGoogleIdentity(context);
}

export async function requireR3BabReportIdentity(
  context: SessionContext,
  date: string
): Promise<R3BabReportIdentity> {
  await assertR3BabReportRoute(context, date);

  const session =
    await resolveBabSessionAuthorization(context);

    if (session) {
    return session;
  }

  return readVerifiedGoogleIdentity(context);
}

/** Read-only history identity from the authenticated Vercel session.
 * Does not require Google Identity or a spreadsheet ACL. Write routes keep
 * using requireR3BabReportIdentity and their existing stronger proof. */
export type R3BabHistoryIdentity = {
  authenticationMode: "PROFIN_SESSION";
  userId: string;
};

export async function requireR3BabHistoryIdentity(
  context: SessionContext,
  date: string
): Promise<R3BabHistoryIdentity> {
  assertPermission(context, "shift:read");
  const expectedBookId = context.locationId === "main"
    ? BAB_SPREADSHEET_ID
    : context.locationId === "alternatyva" &&
      process.env.PROFIN_ALT_SHIFT_REPORTS_ENABLED === "true"
      ? "1Xq-byiSUVSOhNB30rDGrt9WecxI9unZEMXwxvwuhPM8"
      : null;
  if (!expectedBookId || context.projectId !== "demo-project" ||
      ![2026, 2027].includes(context.activeYear) ||
      !["OWNER", "SENIOR_ADMIN"].includes(context.role) ||
      typeof context.userId !== "string" || !context.userId.trim()) {
    throw new AppError({status:403, code:"SHIFT_HISTORY_ROLE_DENIED",
      userMessage:"Недостатньо прав для перегляду історії."});
  }
  const route = await resolveAppsScriptAnnualRoute(context, date);
  if (route.projectId !== context.projectId ||
      route.locationId !== context.locationId || route.year !== context.activeYear ||
      route.routeMode !== "PRODUCTION" || route.status !== "ACTIVE" ||
      route.spreadsheetId !== expectedBookId) {
    throw new AppError({status:403, code:"SHIFT_HISTORY_ROUTE_DENIED",
      userMessage:"Фінансовий маршрут історії не підтверджено."});
  }
  return { authenticationMode: "PROFIN_SESSION", userId: context.userId };
}
