import type { AddressInfo } from "node:net";
import type { ClientToServerEvents, ServerToClientEvents } from "@beatroom/shared";
import { io as createClient, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createBeatroomServer } from "./server.js";
import { silentLogger } from "./test/socketTestUtils.js";

describe("createBeatroomServer", () => {
  const clientOrigin = "http://localhost:5173";
  const bundle = createBeatroomServer({ clientOrigin });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      bundle.httpServer.listen(0, "127.0.0.1", () => {
        const addr = bundle.httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      void bundle.io.close(() => resolve());
    });
  });

  it("sets Access-Control-Allow-Origin for CLIENT_ORIGIN on REST requests", async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: clientOrigin },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(clientOrigin);
  });

  it("accepts typed Socket.io client connections", async () => {
    const client: Socket<ServerToClientEvents, ClientToServerEvents> = createClient(baseUrl, {
      transports: ["websocket"],
    });

    await new Promise<void>((resolve, reject) => {
      client.once("connect", () => resolve());
      client.once("connect_error", (err) => reject(err));
    });

    expect(client.connected).toBe(true);
    client.disconnect();
  });
});

describe("createBeatroomServer judge wiring", () => {
  it("passes generateJudgeComment through to match results", async () => {
    const generateJudgeComment = vi.fn(() => "Wired judge.");
    const onMatchResults = vi.fn();
    const bundle = createBeatroomServer({
      clientOrigin: "http://localhost:5173",
      log: silentLogger,
      generateJudgeComment,
    });
    bundle.matchManager.setHooks({ onMatchResults });
    const room = bundle.rooms.createRoom("duel");
    room.match!.phase = "voting";

    expect(bundle.matchManager.transition(room, "VOTING_ENDED")).toBe("results");
    await vi.waitFor(() => expect(onMatchResults).toHaveBeenCalledTimes(1));

    expect(generateJudgeComment).toHaveBeenCalledTimes(1);
    expect(onMatchResults.mock.calls[0]?.[1]).toMatchObject({ judgeComment: "Wired judge." });

    bundle.matchManager.clearTimers(room);
    bundle.persistence.stopAll();
    await new Promise<void>((resolve) => {
      void bundle.io.close(() => resolve());
    });
  });
});
