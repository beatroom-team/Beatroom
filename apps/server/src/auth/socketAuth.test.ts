import { EVENTS } from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createTestAuth } from "../test/authFakes.js";
import {
  silentLogger,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
} from "../test/socketTestUtils.js";
import type { AuthService } from "./AuthService.js";
import { createSocketAuth } from "./socketAuth.js";

let started: StartedTestServer | undefined;

afterEach(async () => {
  await started?.close();
  started = undefined;
});

async function signedUp(auth: AuthService) {
  const result = await auth.signup({ username: "kit", password: "correct horse" });
  if (!result.ok) throw new Error("signup failed");
  return result;
}

describe("createSocketAuth", () => {
  it("puts the account on socket.data for a valid token", async () => {
    const { auth } = createTestAuth();
    const { token, account } = await signedUp(auth);
    const socket = { handshake: { auth: { token } }, data: {} } as never as Parameters<
      ReturnType<typeof createSocketAuth>
    >[0];
    let called = 0;
    await createSocketAuth(auth, silentLogger)(socket, (err) => {
      expect(err).toBeUndefined();
      called += 1;
    });
    expect(called).toBe(1);
    expect((socket.data as { account?: unknown }).account).toEqual(account);
  });

  it.each([{}, { token: "" }, { token: 42 }, { token: "unknown" }])(
    "connects a guest for handshake auth %j",
    async (handshakeAuth) => {
      const { auth } = createTestAuth();
      const socket = { handshake: { auth: handshakeAuth }, data: {} } as never as Parameters<
        ReturnType<typeof createSocketAuth>
      >[0];
      let errorPassed: unknown = "not called";
      await createSocketAuth(auth, silentLogger)(socket, (err) => {
        errorPassed = err;
      });
      expect(errorPassed).toBeUndefined();
      expect(socket.data).toEqual({});
    },
  );

  it("connects a guest when the session lookup fails", async () => {
    const { auth } = createTestAuth();
    auth.resolve = () => Promise.reject(new Error("db down"));
    const socket = { handshake: { auth: { token: "abc" } }, data: {} } as never as Parameters<
      ReturnType<typeof createSocketAuth>
    >[0];
    let errorPassed: unknown = "not called";
    await createSocketAuth(auth, silentLogger)(socket, (err) => {
      errorPassed = err;
    });
    expect(errorPassed).toBeUndefined();
    expect(socket.data).toEqual({});
  });
});

describe("join-room with an account (plan §2.7)", () => {
  it("joins with the account id; guests and a second tab get room-only ids", async () => {
    const { auth } = createTestAuth();
    const { token, account } = await signedUp(auth);
    started = await startTestServer({ auth });
    const code = started.bundle.rooms.createRoom("jam")._id;
    const join = { roomCode: code, color: "#e0805f", role: "spectator" as const };

    const signedIn = await started.connect({ token });
    signedIn.emit(EVENTS.JOIN_ROOM, { ...join, nickname: "Kit" });
    const state = await waitForEvent(signedIn, EVENTS.ROOM_STATE);
    expect(state.selfId).toBe(account.id);
    const seats = () => [...started!.bundle.rooms.getRoom(code)!.users.values()];
    expect(seats().find((u) => u.id === account.id)?.accountId).toBe(account.id);
    // The seat shows the account's profile picture (#176); guests have none.
    expect(state.users.find((u) => u.id === account.id)?.avatar).toEqual({ kind: "initials" });

    const guest = await started.connect();
    guest.emit(EVENTS.JOIN_ROOM, { ...join, nickname: "Guest" });
    const guestState = await waitForEvent(guest, EVENTS.ROOM_STATE);
    expect(guestState.selfId).not.toBe(account.id);

    const secondTab = await started.connect({ token });
    secondTab.emit(EVENTS.JOIN_ROOM, { ...join, nickname: "Kit again" });
    const tabState = await waitForEvent(secondTab, EVENTS.ROOM_STATE);
    expect(tabState.selfId).not.toBe(account.id);
    expect(new Set([state.selfId, guestState.selfId, tabState.selfId]).size).toBe(3);
    // Only the first seat counts for the account (#175): guests and a second tab don't.
    expect(
      seats()
        .filter((u) => u.accountId)
        .map((u) => u.id),
    ).toEqual([account.id]);
  });

  it("keeps the account id when the same socket joins again", async () => {
    const { auth } = createTestAuth();
    const { token, account } = await signedUp(auth);
    started = await startTestServer({ auth });
    const code = started.bundle.rooms.createRoom("jam")._id;
    const client = await started.connect({ token });
    const payload = { roomCode: code, nickname: "Kit", color: "#e0805f", role: "player" as const };

    client.emit(EVENTS.JOIN_ROOM, payload);
    await waitForEvent(client, EVENTS.ROOM_STATE);
    client.emit(EVENTS.JOIN_ROOM, payload);
    expect((await waitForEvent(client, EVENTS.ROOM_STATE)).selfId).toBe(account.id);
  });
});
