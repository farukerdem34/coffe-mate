import { authenticateRequest } from "./auth";
import { sendBreakMatchNotification } from "./notify";
import {
  getBreakState,
  MAX_MESSAGE_LENGTH,
  parseYouTubeVideoId,
  toggleUserBreak,
  toStatusResponse,
  updateUser,
} from "./state";
import { USER_STATUSES } from "./types";
import type { Env, ToggleResponse, UserExtras } from "./types";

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
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Bad Request" }, 400);
      }

      if (typeof body !== "object" || body === null) {
        return jsonResponse({ error: "Bad Request" }, 400);
      }

      const raw = body as Record<string, unknown>;
      const extras: UserExtras = {};

      if (raw.status !== undefined) {
        if (!(USER_STATUSES as readonly unknown[]).includes(raw.status)) {
          return jsonResponse({ error: "Invalid status" }, 400);
        }
        extras.status = raw.status as UserExtras["status"];
      }

      if (raw.message !== undefined) {
        if (typeof raw.message !== "string") {
          return jsonResponse({ error: "Invalid message" }, 400);
        }
        const message = raw.message.trim();
        if (message.length > MAX_MESSAGE_LENGTH) {
          return jsonResponse({ error: "Message too long" }, 400);
        }
        extras.message = message;
      }

      if (raw.music !== undefined) {
        if (typeof raw.music !== "string") {
          return jsonResponse({ error: "Invalid music" }, 400);
        }
        // "" clears the track; anything else must be a parseable YouTube link.
        const videoId =
          raw.music.trim() === "" ? "" : parseYouTubeVideoId(raw.music);
        if (videoId === null) {
          return jsonResponse({ error: "Invalid YouTube link" }, 400);
        }
        extras.music = videoId;
      }

      if (Object.keys(extras).length === 0) {
        return jsonResponse({ error: "Nothing to update" }, 400);
      }

      const state = await updateUser(env, userId, extras);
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
