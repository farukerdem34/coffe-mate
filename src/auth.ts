import type { Env, UserId } from "./types";

const textEncoder = new TextEncoder();

async function timingSafeTokenEqual(
  provided: string,
  expected: string | undefined,
): Promise<boolean> {
  if (!expected || expected.length === 0) {
    return false;
  }

  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", textEncoder.encode(provided)),
    crypto.subtle.digest("SHA-256", textEncoder.encode(expected)),
  ]);

  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  const token = match?.[1];
  return token && token.length > 0 ? token : null;
}

export async function authenticateToken(
  token: string,
  env: Env,
): Promise<UserId | null> {
  const [isUserA, isUserB] = await Promise.all([
    timingSafeTokenEqual(token, env.TOKEN_A),
    timingSafeTokenEqual(token, env.TOKEN_B),
  ]);

  if (isUserA) {
    return "userA";
  }

  if (isUserB) {
    return "userB";
  }

  return null;
}

export async function authenticateRequest(
  request: Request,
  env: Env,
): Promise<UserId | null> {
  const token = extractBearerToken(request);
  if (!token) {
    return null;
  }

  return authenticateToken(token, env);
}
