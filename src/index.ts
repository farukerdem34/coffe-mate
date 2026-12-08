import { authenticateRequest } from "./auth";
import { sendBreakMatchNotification } from "./notify";
import { getBreakState, toggleUserBreak, toStatusResponse } from "./state";
import type { Env, ToggleResponse } from "./types";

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
    if (request.method !== "GET") {
      return jsonResponse({ error: "Method Not Allowed" }, 405, {
        Allow: "GET",
      });
    }

    const state = await getBreakState(env);
    return jsonResponse(toStatusResponse(state, userId, env));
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
