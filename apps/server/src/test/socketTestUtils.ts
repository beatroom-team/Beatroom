import type { AddressInfo } from "node:net";
import type { ClientToServerEvents, ServerToClientEvents } from "@beatroom/shared";
import { io as createClient, type Socket } from "socket.io-client";
import { createLogger } from "../logger.js";
import { DEFAULT_THEME } from "../match/lobby.js";
import { createBeatroomServer, type BeatroomServerBundle, type ServerOptions } from "../server.js";

export type TestClient = Socket<ServerToClientEvents, ClientToServerEvents>;

export const silentLogger = createLogger({ stdout: () => {}, stderr: () => {} });

/** Typed helper waiting for the next emission of a server -> client event. */
export function waitForEvent<K extends keyof ServerToClientEvents>(
  client: TestClient,
  event: K,
  timeoutMs = 3_000,
): Promise<Parameters<ServerToClientEvents[K]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for event "${String(event)}"`));
    }, timeoutMs);

    const listener = (payload: Parameters<ServerToClientEvents[K]>[0]) => {
      clearTimeout(timer);
      resolve(payload);
    };

    (
      client as unknown as {
        once: (ev: K, cb: (p: Parameters<ServerToClientEvents[K]>[0]) => void) => void;
      }
    ).once(event, listener);
  });
}

/** Ensures an event is NOT emitted within `windowMs` (used for leak & rate-limit assertions). */
export function expectNoEvent<K extends keyof ServerToClientEvents>(
  client: TestClient,
  event: K,
  windowMs = 150,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const onUnexpected = (payload: unknown) => {
      clearTimeout(timer);
      reject(new Error(`Unexpected event "${String(event)}": ${JSON.stringify(payload)}`));
    };
    const timer = setTimeout(() => {
      (client as unknown as { off: (ev: K, cb: (p: unknown) => void) => void }).off(
        event,
        onUnexpected,
      );
      resolve();
    }, windowMs);

    (client as unknown as { once: (ev: K, cb: (p: unknown) => void) => void }).once(
      event,
      onUnexpected,
    );
  });
}

export type StartedTestServer = {
  bundle: BeatroomServerBundle;
  baseUrl: string;
  /** `auth` is sent in the handshake, e.g. `{ token }` for a signed-in client (plan §2.7). */
  connect: (auth?: Record<string, unknown>) => Promise<TestClient>;
  close: () => Promise<void>;
};

export async function startTestServer(
  options: Partial<ServerOptions> = {},
): Promise<StartedTestServer> {
  const bundle = createBeatroomServer({
    clientOrigins: ["http://localhost:5173"],
    log: silentLogger,
    ...options,
    // Deterministic by default: the Lo-fi theme, unless a test injects drawTheme or rng.
    drawTheme: options.drawTheme ?? (options.rng ? undefined : () => DEFAULT_THEME),
  });

  const baseUrl = await new Promise<string>((resolve) => {
    bundle.httpServer.listen(0, "127.0.0.1", () => {
      const addr = bundle.httpServer.address() as AddressInfo;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });

  const clients: TestClient[] = [];

  async function connect(auth?: Record<string, unknown>): Promise<TestClient> {
    const c: TestClient = createClient(baseUrl, {
      transports: ["websocket"],
      forceNew: true,
      ...(auth ? { auth } : {}),
    });
    clients.push(c);
    await new Promise<void>((resolve, reject) => {
      c.once("connect", () => resolve());
      c.once("connect_error", reject);
    });
    return c;
  }

  async function close(): Promise<void> {
    bundle.persistence.stopAll();
    for (const c of clients) {
      c.disconnect();
    }
    await new Promise<void>((resolve) => {
      void bundle.io.close(() => resolve());
    });
  }

  return { bundle, baseUrl, connect, close };
}
