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
}

interface WsAttachment {
  userId: UserId | null;
  connectedAt: number;
}

/**
 * Single-instance room: holds both users' WebSockets via Hibernation API and
 * persists state in Durable Object storage so concurrent mutations cannot
 * overwrite each other.
 */
export class BreakRoom {
  private authInFlight = new WeakSet<WebSocket>();
  private closedSockets = new WeakSet<WebSocket>();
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

  // --- WebSocket: hibernatable sockets, auth via first message, pure broadcast ---

  private async scheduleAuthSweep(deadline: number): Promise<void> {
    const existing = await this.ctx.storage.getAlarm();
    if (existing === null || deadline < existing) {
      await this.ctx.storage.setAlarm(deadline);
    }
  }

  private async handleWebSocket(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const now = Date.now();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      userId: null,
      connectedAt: now,
    } satisfies WsAttachment);
    await this.scheduleAuthSweep(now + AUTH_TIMEOUT_MS);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att?.userId || this.authInFlight.has(ws) || this.closedSockets.has(ws)) {
      return; // clients never need to send anything after auth
    }

    this.authInFlight.add(ws);
    let userId: UserId | null = null;
    try {
      const raw = typeof message === "string" ? message : "";
      const msg: unknown = JSON.parse(raw);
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
    } finally {
      this.authInFlight.delete(ws);
    }

    if (this.closedSockets.has(ws)) {
      return;
    }

    if (!userId) {
      ws.close(WS_CLOSE_UNAUTHORIZED, "unauthorized");
      return;
    }

    ws.serializeAttachment({
      userId,
      connectedAt: att?.connectedAt ?? Date.now(),
    } satisfies WsAttachment);

    const state = await this.getState();
    if (!this.closedSockets.has(ws)) {
      this.sendState(ws, userId, state);
    }
  }

  webSocketClose(ws: WebSocket): void {
    this.closedSockets.add(ws);
    this.authInFlight.delete(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.closedSockets.add(ws);
    this.authInFlight.delete(ws);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    let nextDeadline: number | null = null;

    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att || att.userId) {
        continue;
      }
      const deadline = att.connectedAt + AUTH_TIMEOUT_MS;
      if (now >= deadline) {
        try {
          ws.close(WS_CLOSE_AUTH_TIMEOUT, "auth timeout");
        } catch {
          // already closed
        }
      } else {
        nextDeadline =
          nextDeadline === null ? deadline : Math.min(nextDeadline, deadline);
      }
    }

    if (nextDeadline !== null) {
      await this.ctx.storage.setAlarm(nextDeadline);
    }
  }

  private sendState(
    socket: WebSocket,
    userId: UserId,
    state: BreakState,
  ): void {
    const message: StateMessage = {
      type: "state",
      state: toStatusResponse(state, userId, this.env),
    };
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // socket already closed
    }
  }

  private broadcast(state: BreakState): void {
    for (const socket of this.ctx.getWebSockets()) {
      const att = socket.deserializeAttachment() as WsAttachment | null;
      if (att?.userId) {
        this.sendState(socket, att.userId, state);
      }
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
        this.broadcast(state);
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
      this.broadcast(state);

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
      this.broadcast(state);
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
      this.broadcast(state);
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
