import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createConnection, createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const directory = join(homedir(), ".borough-buddy-demo");
mkdirSync(directory, { recursive: true, mode: 0o700 });
const socket = join(directory, "control.sock");
const port = {
  postgres: 55432,
  smtp: 11025,
  mail: 18025,
  api: 14000,
  web: 18081,
};
const action = process.argv[2];
const control = () =>
  new Promise((resolve, reject) => {
    const connection = createConnection(socket);
    connection.once("connect", () => resolve(connection));
    connection.once("error", reject);
  });

if (action === "stop") {
  const connection = await control().catch((error) => {
    if (["ENOENT", "ECONNREFUSED"].includes(error.code)) return null;
    throw error;
  });
  if (connection) {
    connection.resume();
    connection.end("stop");
    await new Promise((resolve) => connection.once("close", resolve));
  }
  console.log("Borough Buddy demo is stopped.");
} else if (action === "start") {
  if (existsSync(socket)) {
    const existing = await control().catch((error) => {
      if (["ENOENT", "ECONNREFUSED"].includes(error.code)) return null;
      throw error;
    });
    if (existing) {
      existing.end();
      throw new Error(
        "The demo is already running. Use pnpm demo:stop to stop it.",
      );
    }
    rmSync(socket, { force: true });
  }
  await start();
} else {
  throw new Error("Use pnpm demo:start or pnpm demo:stop.");
}

async function start() {
  const children = new Set();
  const passwordFile = join(directory, "password");
  const stateFile = join(directory, "accounts.json");
  if (!existsSync(passwordFile)) {
    writeFileSync(passwordFile, randomBytes(32).toString("hex") + "\n", {
      mode: 0o600,
    });
  }
  const password = readFileSync(passwordFile, "utf8").trim();
  const web = "http://localhost:" + port.web;
  const api = "http://localhost:" + port.api;
  const inbox = "http://localhost:" + port.mail;
  const url = (user, credential = user) =>
    `postgres://${user}:${credential}@127.0.0.1:${port.postgres}/borough_buddy`;
  const nativeFile = join(directory, "native.json");
  const native = existsSync(nativeFile)
    ? JSON.parse(readFileSync(nativeFile, "utf8"))
    : {};
  const env = {
    ...process.env,
    ...(native.nodeBin
      ? { PATH: native.nodeBin + ":" + process.env.PATH }
      : {}),
    NODE_ENV: "development",
    API_PORT: String(port.api),
    API_HOST: "127.0.0.1",
    AUTH_BASE_URL: api,
    CLIENT_ORIGIN: web,
    AUTH_SECRET: password,
    GLOBAL_AGENT_ENABLED: "false",
    DATABASE_URL: url("borough_api"),
    AUTH_DATABASE_URL: url("borough_auth"),
    AGENT_DATABASE_URL: url("borough_agent"),
    WORKER_DATABASE_URL: url("borough_worker"),
    MIGRATIONS_DATABASE_URL: url("borough", password),
    EXPO_PUBLIC_API_URL: api,
    EXPO_PUBLIC_EAS_PROJECT_ID: "",
    EXPO_OFFLINE: "1",
    SMTP_HOST: "127.0.0.1",
    SMTP_SECURE: "false",
    SMTP_PORT: String(port.smtp),
    BOROUGH_FIXTURE_API_PORT: String(port.api),
    BOROUGH_FIXTURE_MAIL_PORT: String(port.mail),
    BOROUGH_FIXTURE_SMTP_PORT: String(port.smtp),
    BOROUGH_DEMO_ACCOUNTS_FILE: stateFile,
    BOROUGH_POSTGRES_PORT: String(port.postgres),
    BOROUGH_SMTP_PORT: String(port.smtp),
    BOROUGH_MAIL_PORT: String(port.mail),
    BOROUGH_POSTGRES_PASSWORD: password,
    COMPOSE_PROJECT_NAME: "borough-buddy-demo",
  };
  const postgresBin =
    process.env.BOROUGH_DEMO_POSTGRES_BIN ?? native.postgresBin;
  const mailpit = process.env.BOROUGH_DEMO_MAILPIT ?? native.mailpit;
  const composeServices = [];

  let closing = false;
  let finish;
  const stopped = new Promise((resolve) => {
    finish = resolve;
  });

  function launch(command, args, options = {}) {
    if (closing) throw new Error("The demo was stopped.");
    const child = spawn(command, args, {
      env,
      detached: true,
      stdio: "inherit",
      ...options,
    });
    children.add(child);
    const done = new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => {
        children.delete(child);
        if (code === 0 || closing) resolve();
        else reject(new Error(`${command} exited with status ${code}`));
      });
    });
    done.catch(() => {});
    return { child, done };
  }

  function watch(service) {
    service.done.then(
      () => {
        if (!closing) stop(new Error("A demo service exited."));
      },
      (error) => {
        if (!closing) stop(error);
      },
    );
  }

  function stop(error) {
    if (closing) return;
    closing = true;
    if (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
    for (const child of children) {
      if (child.pid) {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {}
      }
    }
    finish();
  }

  const server = createServer({ allowHalfOpen: true }, (connection) => {
    connection.once("data", async (data) => {
      if (data.toString() === "stop") {
        stop();
        await completion;
      }
      connection.end();
    });
    connection.once("end", () => {
      if (!closing) connection.end();
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socket, resolve);
  });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  const completion = (async () => {
    try {
      if (Boolean(postgresBin) !== Boolean(mailpit)) {
        throw new Error(
          "Set both BOROUGH_DEMO_POSTGRES_BIN and BOROUGH_DEMO_MAILPIT for native startup.",
        );
      }
      for (const [name, number] of Object.entries(port)) {
        if (await canConnect(number)) {
          throw new Error(`Demo port ${number} (${name}) is already in use.`);
        }
      }
      if (postgresBin && mailpit) {
        const data = join(directory, "postgres");
        if (!existsSync(join(data, "PG_VERSION"))) {
          await launch(join(postgresBin, "initdb"), [
            "-D",
            data,
            "-U",
            "borough",
            "--encoding=UTF8",
            "--locale=C",
            "--auth-local=trust",
            "--auth-host=scram-sha-256",
            "--pwfile=" + passwordFile,
          ]).done;
        }
        watch(
          launch(join(postgresBin, "postgres"), [
            "-D",
            data,
            "-h",
            "127.0.0.1",
            "-p",
            String(port.postgres),
            "-k",
            directory,
          ]),
        );
        watch(
          launch(mailpit, [
            "--disable-version-check",
            "--listen",
            "127.0.0.1:" + port.mail,
            "--smtp",
            "127.0.0.1:" + port.smtp,
            "--smtp-allowed-recipients",
            "@boroughbuddy\\.test$",
          ]),
        );
        await until(() => canConnect(port.postgres), "PostgreSQL");
        const bootstrap = launch(
          join(postgresBin, "psql"),
          [
            "-h",
            directory,
            "-p",
            String(port.postgres),
            "-U",
            "borough",
            "-d",
            "postgres",
            "-v",
            "ON_ERROR_STOP=1",
            "-f",
            "-",
          ],
          { stdio: ["pipe", "inherit", "inherit"] },
        );
        bootstrap.child.stdin.end(
          "SELECT 'CREATE DATABASE borough_buddy' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'borough_buddy') " +
            String.fromCharCode(92) +
            "gexec\n",
        );
        await bootstrap.done;
      } else {
        await launch("docker", [
          "compose",
          "up",
          "--wait",
          "postgres",
          "mailpit",
        ]).done;
        composeServices.push("postgres", "mailpit");
      }
      await until(() => ready(inbox + "/api/v1/messages?limit=1"), "Mailpit");
      await launch("pnpm", ["db:migrate"]).done;
      if (process.env.BOROUGH_DEMO_VERIFY === "1") {
        await launch(
          "pnpm",
          [
            "--filter",
            "@boroughbuddy/db",
            "exec",
            "node",
            "--import",
            "tsx",
            "--test",
            "test/resident-acceptance.test.ts",
          ],
          {
            env: { ...env, NODE_ENV: "test" },
          },
        ).done;
      }
      await launch("pnpm", ["demo:setup"]).done;
      if (closing) return;
      watch(launch("pnpm", ["--filter", "@boroughbuddy/api", "start"]));
      watch(launch("pnpm", ["--filter", "@boroughbuddy/worker", "start"]));
      watch(
        launch("pnpm", [
          "--filter",
          "@boroughbuddy/mobile",
          "web",
          "--localhost",
          "--port",
          String(port.web),
        ]),
      );
      await until(
        async () => (await ready(api + "/health")) && (await ready(web)),
        "the API and app",
      );
      console.log("App: " + web + "\nInbox: " + inbox);
      const accounts = JSON.parse(readFileSync(stateFile, "utf8"));
      console.log(
        "Confirmed gathering: " +
          accounts.confirmed +
          "\nInvitation: " +
          accounts.invited,
      );
      await stopped;
    } catch (error) {
      stop(error);
    } finally {
      if (composeServices.length) {
        const driver = spawn(
          "docker",
          ["compose", "stop", ...composeServices],
          { env, stdio: "inherit" },
        );
        await new Promise((resolve) => {
          driver.once("error", resolve);
          driver.once("close", resolve);
        });
      }
      for (let i = 0; children.size > 0 && i < 30; i += 1) await delay(100);
      server.close();
      rmSync(socket, { force: true });
    }
  })();
  await completion;
}

async function until(check, description) {
  for (let i = 0; i < 60; i += 1) {
    if (await check()) return;
    await delay(500);
  }
  throw new Error("Timed out waiting for " + description + ".");
}

function canConnect(port) {
  return new Promise((resolve) => {
    const connection = createConnection({ host: "127.0.0.1", port });
    connection.once("connect", () => {
      connection.end();
      resolve(true);
    });
    connection.once("error", () => resolve(false));
  });
}

async function ready(url) {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(1_000) })).ok;
  } catch {
    return false;
  }
}
