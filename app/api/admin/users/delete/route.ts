import {
  apiFail,
  apiFromError,
  apiOk,
  getRequestId
} from "@/lib/server/api";

import { createId } from "@/lib/server/crypto";
import { db } from "@/lib/server/db";
import { AppError } from "@/lib/server/errors";
import { assertPermission } from "@/lib/server/rbac";
import { requireSessionContext } from "@/lib/server/session";

export const runtime = "nodejs";

export async function DELETE(request: Request) {
  const requestId = getRequestId(request);

  try {
    const context = await requireSessionContext();

    assertPermission(context, "users:manage");

    if (context.role !== "OWNER") {
      return apiFail(requestId, {
        status: 403,
        code: "OWNER_REQUIRED",
        userMessage: "Видаляти користувачів може лише власник."
      });
    }

    if (
      request.headers.get("origin") !==
      new URL(request.url).origin
    ) {
      return apiFail(requestId, {
        status: 403,
        code: "ORIGIN_DENIED",
        userMessage: "Недозволене походження запиту."
      });
    }

    if (
      request.headers.get("content-type")
        ?.split(";")[0].trim() !== "application/json"
    ) {
      return apiFail(requestId, {
        status: 415,
        code: "JSON_REQUIRED",
        userMessage: "Некоректний формат запиту."
      });
    }

    const body = await request.json().catch(() => null);

    const userId =
      typeof body?.userId === "string"
        ? body.userId.trim()
        : "";

    if (!userId || userId.length > 200 || body?.confirmed !== true) {
      return apiFail(requestId, {
        status: 400,
        code: "INVALID_DELETE_REQUEST",
        userMessage: "Потрібне підтвердження видалення."
      });
    }

    if (userId === context.userId) {
      return apiFail(requestId, {
        status: 403,
        code: "CANNOT_DELETE_SELF",
        userMessage: "Не можна видалити власний акаунт."
      });
    }

    const sql = db();
    const projectId = context.projectId;

    const result = await sql.begin(async tx => {
      const owners = await tx`
        SELECT u.user_id
        FROM public.users u
        JOIN public.sessions s
          ON s.user_id = u.user_id
          AND s.project_id = u.project_id
        WHERE u.user_id = ${context.userId}
          AND u.project_id = ${projectId}
          AND u.role = 'OWNER'
          AND u.status = 'ACTIVE'
          AND u.revoked_at IS NULL
          AND s.session_id = ${context.sessionId}
          AND s.revoked_at IS NULL
          AND s.expires_at > NOW()
          AND s.token_version = u.token_version
        FOR UPDATE OF u, s
      `;

      if (owners.length !== 1) {
        throw new AppError({
          status: 403,
          code: "OWNER_REQUIRED",
          userMessage: "Повноваження власника не підтверджено."
        });
      }

      const targets = await tx`
        SELECT user_id, role, status
        FROM public.users
        WHERE user_id = ${userId}
          AND project_id = ${projectId}
        FOR UPDATE
      `;

      const target = targets[0];

      if (!target) {
        throw new AppError({
          status: 404,
          code: "USER_NOT_FOUND",
          userMessage: "Користувача не знайдено або вже видалено."
        });
      }

      if (
        !["CASHIER", "SENIOR_ADMIN", "OWNER"]
          .includes(String(target.role))
      ) {
        throw new AppError({
          status: 403,
          code: "SYSTEM_USER_PROTECTED",
          userMessage: "Цей обліковий запис захищений від видалення."
        });
      }

      const scope = await tx`
        SELECT EXISTS (
          SELECT 1 FROM public.sessions
          WHERE user_id = ${userId}
            AND project_id <> ${projectId}

          UNION ALL

          SELECT 1 FROM public.invitations
          WHERE user_id = ${userId}
            AND project_id <> ${projectId}

          UNION ALL

          SELECT 1 FROM public.user_locations
          WHERE user_id = ${userId}
            AND project_id <> ${projectId}
        ) AS invalid
      `;

      if (scope[0]?.invalid) {
        throw new AppError({
          status: 409,
          code: "USER_SCOPE_CONFLICT",
          userMessage: "Виявлено несумісні міжпроєктні зв’язки."
        });
      }

      const googleTables = await tx`
        SELECT
          to_regclass(
            'public.profin_google_identity_links'
          ) IS NOT NULL AS links,

          to_regclass(
            'public.profin_google_link_requests'
          ) IS NOT NULL AS requests,

          to_regclass(
            'public.profin_google_link_challenges'
          ) IS NOT NULL AS challenges
      `;

      const tables = googleTables[0];

      const installed = [
        tables.links,
        tables.requests,
        tables.challenges
      ];

      if (installed.some(Boolean) && !installed.every(Boolean)) {
        throw new AppError({
          status: 409,
          code: "GOOGLE_SCHEMA_INCOMPLETE",
          userMessage: "Структура Google-прив’язок неповна."
        });
      }

      let deletedGoogleLinks = 0;
      let deletedGoogleRequests = 0;
      let deletedGoogleChallenges = 0;

      if (installed.every(Boolean)) {
        const links = await tx`
          DELETE FROM public.profin_google_identity_links
          WHERE user_id = ${userId}
            AND project_id = ${projectId}
          RETURNING link_id
        `;

        deletedGoogleLinks = links.length;

        const requests = await tx`
          DELETE FROM public.profin_google_link_requests
          WHERE user_id = ${userId}
            AND project_id = ${projectId}
          RETURNING request_id
        `;

        deletedGoogleRequests = requests.length;

        const challenges = await tx`
          DELETE FROM public.profin_google_link_challenges
          WHERE user_id = ${userId}
            AND project_id = ${projectId}
          RETURNING challenge_id
        `;

        deletedGoogleChallenges = challenges.length;
      }

      const sessions = await tx`
        DELETE FROM public.sessions
        WHERE user_id = ${userId}
          AND project_id = ${projectId}
        RETURNING session_id
      `;

      const invitations = await tx`
        DELETE FROM public.invitations
        WHERE user_id = ${userId}
          AND project_id = ${projectId}
        RETURNING invitation_id
      `;

      const locations = await tx`
        DELETE FROM public.user_locations
        WHERE user_id = ${userId}
          AND project_id = ${projectId}
        RETURNING location_id
      `;

      const deleted = await tx`
        DELETE FROM public.users
        WHERE user_id = ${userId}
          AND project_id = ${projectId}
        RETURNING user_id
      `;

      if (deleted.length !== 1) {
        throw new Error("USER_DELETE_POSTCHECK_FAILED");
      }

      const summary = {
        userId,
        deleted: true,
        deletedSessions: sessions.length,
        deletedInvitations: invitations.length,
        deletedLocations: locations.length,
        deletedGoogleLinks,
        deletedGoogleRequests,
        deletedGoogleChallenges
      };

      await tx`
        INSERT INTO public.audit_events (
          event_id,
          request_id,
          actor_user_id,
          actor_role,
          project_id,
          location_id,
          financial_year,
          action,
          target_type,
          target_id,
          before_snapshot,
          after_snapshot,
          result
        )
        VALUES (
          ${createId("evt")},
          ${requestId},
          ${context.userId},
          ${context.role},
          ${projectId},
          ${context.locationId},
          ${context.activeYear},
          'USER_DELETED',
          'USER',
          ${userId},
          ${JSON.stringify({
            role: target.role,
            status: target.status
          })}::jsonb,
          ${JSON.stringify(summary)}::jsonb,
          'COMPLETED'
        )
      `;

      return summary;
    });

    return apiOk(
      requestId,
      result,
      "Користувача та його доступи видалено.",
      "USER_DELETED"
    );

  } catch (error) {
    if ((error as { code?: string })?.code === "23503") {
      return apiFail(requestId, {
        status: 409,
        code: "USER_HAS_PROTECTED_REFERENCES",
        userMessage:
          "Користувач має захищені залежності. Видалення скасовано."
      });
    }

    return apiFromError(requestId, error);
  }
}