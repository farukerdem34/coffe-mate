import { BreakRoom, jsonResponse, roomStub } from "./room.ts";
import type { Env } from "./types.ts";

export { BreakRoom };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // All API and WebSocket traffic goes through the single room DO so
    // mutations are serialized and connected clients get pushed updates.
    if (
      url.pathname === "/ws" ||
      url.pathname === "/api" ||
      url.pathname.startsWith("/api/")
    ) {
      try {
        return await roomStub(env).fetch(request);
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
