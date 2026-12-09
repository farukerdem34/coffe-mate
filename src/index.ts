import { authenticateRequest } from "./auth";
import { sendBreakMatchNotification } from "./notify";
import {
  getBreakState,
  setUserStatus,
  toggleUserBreak,
  toStatusResponse,
} from "./state";
import { USER_STATUSES } from "./types";
import type { Env, ToggleResponse, UserStatus } from "./types";

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

async function handleApiRequest(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  pathname: string,
): Promise<Response> {
  const userId = await authenticateRequest(request, env);
  if (!userId) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  if (pathname === "/api/status") {
    if (request.method === "GET") {
      const state = await getBreakState(env);
      return jsonResponse(toStatusResponse(state, userId, env));
    }

    if (request.method === "POST") {
      let status: unknown;
      try {
        const body: unknown = await request.json();
        status =
          typeof body === "object" && body !== null
            ? (body as Record<string, unknown>).status
            : undefined;
      } catch {
        return jsonResponse({ error: "Bad Request" }, 400);
      }

      if (!(USER_STATUSES as readonly unknown[]).includes(status)) {
        return jsonResponse({ error: "Invalid status" }, 400);
      }

      const state = await setUserStatus(env, userId, status as UserStatus);
      return jsonResponse(toStatusResponse(state, userId, env));
    }

    return jsonResponse({ error: "Method Not Allowed" }, 405, {
      Allow: "GET, POST",
    });
  }

  if (pathname === "/api/toggle") {
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405, {
        Allow: "POST",
      });
    }

    const { state, action } = await toggleUserBreak(env, userId);

    if (action === "matched") {
      ctx.waitUntil(sendBreakMatchNotification(env));
    }

    const payload: ToggleResponse = {
      ...toStatusResponse(state, userId, env),
      action,
    };

    return jsonResponse(payload);
  }

  return jsonResponse({ error: "Not Found" }, 404);
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      try {
        return await handleApiRequest(request, env, ctx, url.pathname);
      } catch (error) {
        console.error(
          JSON.stringify({
            message: "unhandled api error",
            path: url.pathname,
            method: request.method,
            error: error instanceof Error ? error.message : String(error),
          }),
        );
        return jsonResponse({ error: "Internal Server Error" }, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
