import { authenticateRequest, authenticateToken } from "./auth.ts";
import { sendBreakMatchNotification } from "./notify.ts";
import {
  applyAtmosphereUpdate,
  applyStreakPaused,
  applyToggleUserBreak,
  applyUserUpdate,
  createDefaultState,
  MAX_MESSAGE_LENGTH,
  normalizeBreakState,
  parseBreakState,
  parseYouTubeVideoId,
  STATE_KEY,
  toStatusResponse,
} from "./state.ts";
import { SEASONS, USER_STATUSES, WEATHERS } from "./types.ts";
import type {
  AtmosphereUpdate,
  BreakState,
  Env,
  Season,
  StatusResponse,
  ToggleAction,
  ToggleResponse,
  UserExtras,
  UserId,
  Weather,
} from "./types.ts";

const AUTH_TIMEOUT_MS = 10_000;
const ROOM_ID = "break-room";
export const WS_CLOSE_UNAUTHORIZED = 4001;
export const WS_CLOSE_AUTH_TIMEOUT = 4008;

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
 * Single-instance room: holds both users' WebSockets and persists state in
 * Durable Object storage so concurrent mutations cannot overwrite each other.
 */
export class BreakRoom {
  private clients = new Map<WebSocket, UserId>();
  private state: BreakState | null = null;
  private ctx: DurableObjectState;
  private env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private async getState(): Promise<BreakState> {
    if (this.state) {
      return this.state;
    }

    await this.ctx.blockConcurrencyWhile(async () => {
      if (this.state) {
        return;
      }

      const stored = await this.ctx.storage.get<unknown>(STATE_KEY);
      if (stored !== undefined) {
        this.state = normalizeBreakState(stored);
        return;
      }

      // One-time migration from legacy COFFE_MATE_KV into strongly consistent DO storage.
      if (this.env.COFFE_MATE_KV) {
        const legacyRaw = await this.env.COFFE_MATE_KV.get(STATE_KEY);
        if (legacyRaw !== null) {
          const migrated = parseBreakState(legacyRaw);
          await this.ctx.storage.put(STATE_KEY, migrated);
          this.state = migrated;
          return;
        }
      }

      this.state = createDefaultState();
    });

    return this.state!;
  }

  private async commitState(next: BreakState): Promise<BreakState> {
    this.state = next;
    try {
      await this.ctx.storage.put(STATE_KEY, next);
    } catch (error) {
      this.state = null;
      throw error;
    }
    return next;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      return this.handleWebSocket(request);
    }

    return this.handleApiRequest(request, url.pathname);
  }

  // --- WebSocket: auth via first message, then pure broadcast channel ---

  private handleWebSocket(request: Request): Response {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    let authenticated = false;
    const authTimer = setTimeout(() => {
      if (!authenticated) {
        server.close(WS_CLOSE_AUTH_TIMEOUT, "auth timeout");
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
        server.close(WS_CLOSE_UNAUTHORIZED, "unauthorized");
        return;
      }

      authenticated = true;
      clearTimeout(authTimer);
      this.clients.set(server, userId);

      const state = await this.getState();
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
        const state = await this.getState();
        return jsonResponse(toStatusResponse(state, userId, this.env));
      }

      if (request.method === "POST") {
        const extras = await this.parseExtras(request);
        if (extras instanceof Response) {
          return extras;
        }

        const current = await this.getState();
        const state = await this.commitState(
          applyUserUpdate(current, userId, extras),
        );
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

      const current = await this.getState();
      const { state: next, action } = applyToggleUserBreak(current, userId);
      const state = await this.commitState(next);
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

      const current = await this.getState();
      const state = await this.commitState(
        applyStreakPaused(current, (body as { paused: boolean }).paused),
      );
      this.broadcast(state, null, userId);
      return jsonResponse(toStatusResponse(state, userId, this.env));
    }

    if (pathname === "/api/atmosphere") {
      if (request.method !== "POST") {
        return jsonResponse({ error: "Method Not Allowed" }, 405, {
          Allow: "POST",
        });
      }

      const update = await this.parseAtmosphereUpdate(request);
      if (update instanceof Response) {
        return update;
      }

      const current = await this.getState();
      const state = await this.commitState(
        applyAtmosphereUpdate(current, update),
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

  private async parseAtmosphereUpdate(
    request: Request,
  ): Promise<AtmosphereUpdate | Response> {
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
    const update: AtmosphereUpdate = {};

    if (raw.season !== undefined) {
      if (!(SEASONS as readonly unknown[]).includes(raw.season)) {
        return jsonResponse({ error: "Invalid season" }, 400);
      }
      update.season = raw.season as Season;
    }

    if (raw.weather !== undefined) {
      if (!(WEATHERS as readonly unknown[]).includes(raw.weather)) {
        return jsonResponse({ error: "Invalid weather" }, 400);
      }
      update.weather = raw.weather as Weather;
    }

    if (Object.keys(update).length === 0) {
      return jsonResponse({ error: "Nothing to update" }, 400);
    }

    return update;
  }
}
