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

export async function resolveBabSessionAuthorization(
  context: SessionContext
) {
  if (
    process.env.PROFIN_BAB_SESSION_AUTH_ENABLED !== "true" ||
    context.projectId !== "demo-project" ||
    context.locationId !== "main" ||
    context.activeYear !== 2026 ||
    context.role !== "SENIOR_ADMIN"
  ) {
    return null;
  }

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