import { authenticateRequest, authenticateToken } from "./auth";
import { sendBreakMatchNotification } from "./notify";
import {
  getBreakState,
  MAX_MESSAGE_LENGTH,
  parseYouTubeVideoId,
  toggleUserBreak,
  toStatusResponse,
  updateStreakPaused,
  updateUser,
} from "./state";
import { USER_STATUSES } from "./types";
import type {
  BreakState,
  Env,
  StatusResponse,
  ToggleAction,
  ToggleResponse,
  UserExtras,
  UserId,
} from "./types";

const AUTH_TIMEOUT_MS = 10_000;
const ROOM_ID = "break-room";

export function roomStub(env: Env): DurableObjectStub {
  return env.BREAK_ROOM.get(env.BREAK_ROOM.idFromName(ROOM_ID));
}

export function jsonResponse(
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

interface StateMessage {
  type: "state";
  state: StatusResponse;
  action: ToggleAction | null;
  actor: UserId | null;
}

/**
 * Single-instance room: holds both users' WebSockets and serializes all
 * state mutations (KV read-modify-write races go through one object).
 */
export class BreakRoom {
  private clients = new Map<WebSocket, UserId>();

  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      return this.handleWebSocket();
    }

    return this.handleApiRequest(request, url.pathname);
  }

  // --- WebSocket: auth via first message, then pure broadcast channel ---

  private handleWebSocket(): Response {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    let authenticated = false;
    const authTimer = setTimeout(() => {
      if (!authenticated) {
        server.close(1008, "auth timeout");
      }
    }, AUTH_TIMEOUT_MS);

    server.addEventListener("message", async (event) => {
      if (authenticated) {
        return; // clients never need to send anything after auth
      }

      let userId: UserId | null = null;
      try {
        const msg: unknown = JSON.parse(String(event.data));
        if (
          typeof msg === "object" &&
          msg !== null &&
          (msg as Record<string, unknown>).type === "auth" &&
          typeof (msg as Record<string, unknown>).token === "string"
        ) {
          userId = await authenticateToken(
            (msg as { token: string }).token,
            this.env,
          );
        }
      } catch {
        // fall through to close below
      }

      if (!userId) {
        server.close(1008, "unauthorized");
        return;
      }

      authenticated = true;
      clearTimeout(authTimer);
      this.clients.set(server, userId);

      const state = await getBreakState(this.env);
      this.sendState(server, userId, state, null, null);
    });

    const cleanup = () => {
      clearTimeout(authTimer);
      this.clients.delete(server);
    };
    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }

  private sendState(
    socket: WebSocket,
    userId: UserId,
    state: BreakState,
    action: ToggleAction | null,
    actor: UserId | null,
  ): void {
    const message: StateMessage = {
      type: "state",
      state: toStatusResponse(state, userId, this.env),
      action,
      actor,
    };
    try {
      socket.send(JSON.stringify(message));
    } catch {
      this.clients.delete(socket);
    }
  }

  private broadcast(
    state: BreakState,
    action: ToggleAction | null,
    actor: UserId | null,
  ): void {
    for (const [socket, userId] of this.clients) {
      this.sendState(socket, userId, state, action, actor);
    }
  }

  // --- HTTP API (same routes as before; mutations now broadcast) ---

  private async handleApiRequest(
    request: Request,
    pathname: string,
  ): Promise<Response> {
    const userId = await authenticateRequest(request, this.env);
    if (!userId) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (pathname === "/api/status") {
      if (request.method === "GET") {
        const state = await getBreakState(this.env);
        return jsonResponse(toStatusResponse(state, userId, this.env));
      }

      if (request.method === "POST") {
        const extras = await this.parseExtras(request);
        if (extras instanceof Response) {
          return extras;
        }

        const state = await updateUser(this.env, userId, extras);
        this.broadcast(state, null, userId);
        return jsonResponse(toStatusResponse(state, userId, this.env));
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

      const { state, action } = await toggleUserBreak(this.env, userId);
      this.broadcast(state, action, userId);

      if (action === "matched") {
        this.ctx.waitUntil(sendBreakMatchNotification(this.env));
      }

      return jsonResponse({
        ...toStatusResponse(state, userId, this.env),
        action,
      } satisfies ToggleResponse);
    }

    if (pathname === "/api/gamification/freeze") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method Not Allowed" }, 405, {
          Allow: "POST",
        });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Bad Request" }, 400);
      }

      if (
        typeof body !== "object" ||
        body === null ||
        typeof (body as Record<string, unknown>).paused !== "boolean"
      ) {
        return jsonResponse({ error: "Invalid paused flag" }, 400);
      }

      const state = await updateStreakPaused(
        this.env,
        (body as { paused: boolean }).paused,
      );
      this.broadcast(state, null, userId);
      return jsonResponse(toStatusResponse(state, userId, this.env));
    }

    return jsonResponse({ error: "Not Found" }, 404);
  }

  /** Validates a POST /api/status body; returns extras or an error response. */
  private async parseExtras(
    request: Request,
  ): Promise<UserExtras | Response> {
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

    return extras;
  }
}
