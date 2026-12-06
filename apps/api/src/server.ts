import "dotenv/config";
import cors from "@fastify/cors";
import Fastify from "fastify";
import { fromNodeHeaders } from "better-auth/node";
import { apiPool, closePools } from "@boroughbuddy/db";
import { v7 } from "uuid";
import { auth } from "./auth.js";
import { registerRoutes } from "./routes.js";

const port = Number(process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? "0.0.0.0";
const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:8081";

const app = Fastify({
  logger: {
    level: process.env.NODE_ENV === "production" ? "info" : "debug",
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.body",
        "req.query",
      ],
      censor: "[redacted]",
    },
  },
  genReqId: () => v7(),
  requestIdHeader: false,
  disableRequestLogging: true,
});

await app.register(cors, {
  origin: clientOrigin,
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
});

app.addHook("onResponse", async (request, reply) => {
  request.log.info(
    { route: request.routeOptions.url, statusCode: reply.statusCode },
    "Request completed",
  );
});

app.get("/health", async () => ({ status: "ok" }));

app.route({
  method: ["GET", "POST"],
  url: "/api/auth/*",
  async handler(request, reply) {
    try {
      const url = new URL(request.url, "http://" + request.headers.host);
      const headers = fromNodeHeaders(request.headers);
      const req = new Request(url.toString(), {
        method: request.method,
        headers,
        ...(request.body === undefined
          ? {}
          : { body: JSON.stringify(request.body) }),
      });
      const response = await auth.handler(req);
      reply.status(response.status);
      response.headers.forEach((value, key) => {
        if (key.toLowerCase() !== "set-cookie") reply.header(key, value);
      });
      const cookies = response.headers.getSetCookie();
      if (cookies.length > 0) reply.header("set-cookie", cookies);
      return reply.send(Buffer.from(await response.arrayBuffer()));
    } catch {
      request.log.error(
        { code: "AUTH_FAILURE" },
        "Authentication request failed",
      );
      return reply.code(500).type("application/problem+json").send({
        type: "about:blank",
        title: "Authentication request failed",
        status: 500,
        code: "AUTH_FAILURE",
      });
    }
  },
});

registerRoutes(app);

app.setErrorHandler((error, request, reply) => {
  const statusCode =
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    typeof error.statusCode === "number"
      ? error.statusCode
      : undefined;
  const status = statusCode && statusCode < 500 ? statusCode : 500;
  const code = status === 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR";
  request.log.error({ code, statusCode: status }, "Request failed");
  return reply
    .code(status)
    .type("application/problem+json")
    .send({
      type: "about:blank",
      title:
        status === 500
          ? "Something went wrong"
          : "Request could not be completed",
      status,
      code,
    });
});

try {
  await apiPool.query("select 1");
  await app.listen({ port, host });
  app.log.info({ host, port }, "Borough Buddy API listening");
} catch {
  app.log.error({ code: "API_START_FAILED" }, "API failed to start");
  await closePools();
  process.exitCode = 1;
}

const shutdown = async () => {
  await app.close();
  await closePools();
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
