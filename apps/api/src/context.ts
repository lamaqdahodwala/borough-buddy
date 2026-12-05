import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest } from "fastify";
import { auth } from "./auth.js";

export interface AuthenticatedRequest extends FastifyRequest {
  residentId?: string;
}

export async function requireResident(
  request: AuthenticatedRequest,
  reply: FastifyReply,
): Promise<string | null> {
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(request.headers),
  });
  if (!session?.user?.id) {
    reply.code(401).type("application/problem+json").send({
      type: "about:blank",
      title: "Authentication required",
      status: 401,
      code: "AUTH_REQUIRED",
    });
    return null;
  }
  request.residentId = session.user.id;
  return session.user.id;
}

export function setUserContext(
  request: AuthenticatedRequest,
): string | undefined {
  return request.residentId;
}
