import "server-only";

import { db } from "@/lib/server/db";
import type { SessionContext } from "@/lib/server/session";

const AUTHORIZED_ADMINS: Readonly<Record<string, string>> =
  Object.freeze({
    "usr_72c5b67c-fc03-4728-b8c8-903dd2a895cb":
      "pediatr.karpenko@gmail.com",

    "usr_0dfa1515-5cce-45af-adf0-d89e776fe5ae":
      "pediatr.karpenko2@gmail.com"
  });

export function isBabSessionAuthorizationEligible(context: SessionContext): boolean {
  const enabled = context.locationId === "main"
    ? process.env.PROFIN_BAB_SESSION_AUTH_ENABLED === "true"
    : context.locationId === "alternatyva" &&
      process.env.PROFIN_ALT_SHIFT_REPORTS_ENABLED === "true" &&
      process.env.PROFIN_ALT_SESSION_AUTH_ENABLED === "true";
  return enabled && context.projectId === "demo-project" &&
    context.activeYear === 2026 && context.role === "SENIOR_ADMIN" &&
    Object.prototype.hasOwnProperty.call(AUTHORIZED_ADMINS, context.userId);
}

export async function resolveBabSessionAuthorization(context: SessionContext) {
  if (!isBabSessionAuthorizationEligible(context)) return null;

  const expectedEmail = AUTHORIZED_ADMINS[context.userId];

  if (!expectedEmail) {
    return null;
  }

  const rows = await db()`
    SELECT lower(trim(email)) AS email
    FROM public.users
    WHERE user_id = ${context.userId}
      AND project_id = ${context.projectId}
      AND role = 'SENIOR_ADMIN'
      AND status = 'ACTIVE'
      AND revoked_at IS NULL
      AND password_reset_required = FALSE
      AND password_hash IS NOT NULL
      AND EXISTS (SELECT 1 FROM public.user_locations ul
        WHERE ul.user_id = ${context.userId}
          AND ul.project_id = ${context.projectId}
          AND ul.location_id = ${context.locationId})
  `;

  if (
    rows.length !== 1 ||
    rows[0].email !== expectedEmail
  ) {
    return null;
  }

  return {
    authenticationMode: "PROFIN_SESSION" as const,
    userId: context.userId,
    email: expectedEmail
  };
}