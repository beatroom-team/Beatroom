import { EVENTS, ERROR_CODES, JoinRoomSchema } from "@beatroom/shared";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RoomsApiError, createLocalRoomsApi, type RoomInfo, type RoomsApi } from "../net/roomsApi";
import { fakeAudioEngine } from "../test/fakeAudioEngine";
import { fakeServer, fakeSocket } from "../test/fakeSocket";
import { renderApp } from "../test/renderApp";

// jsdom has no Web Audio: the gate gets the fake engine's unlock/load.
vi.mock("../audio", () => import("../test/fakeAudioEngine").then((m) => m.fakeAudioModule));
// No network: the app's socket is a fake that answers join-room like the server.
vi.mock("socket.io-client", () => import("../test/fakeSocket").then((m) => m.fakeSocketIoModule));
vi.stubEnv("VITE_SERVER_URL", "http://localhost:3001");

/** What the app emitted, clock sync pings (#30) left out. */
const roomEmits = () => fakeSocket.emitted.filter((e) => e.event !== EVENTS.CLOCK_PING);

beforeEach(() => {
  fakeServer.mode = "jam";
  fakeServer.refuse = null;
  fakeSocket.emitted = [];
});

function apiWith(getRoom: RoomsApi["getRoom"]): RoomsApi {
  return { createRoom: () => Promise.resolve({ code: "k7x2mq" }), getRoom };
}

async function joinAs(nickname: string, role?: "spectator") {
  fireEvent.change(await screen.findByRole("textbox", { name: "Nickname" }), {
    target: { value: nickname },
  });
  if (role) fireEvent.click(screen.getByRole("radio", { name: /Spectator/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Join/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Enter studio" }));
}

describe("Room", () => {
  it("goes join screen → Enter studio → Jam studio", async () => {
    fakeAudioEngine.unlock.mockClear();
    fakeAudioEngine.load.mockClear();
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");

    expect(await screen.findByRole("grid", { name: "Shared grid" })).toBeInTheDocument();
    // The gate unlocks and loads through the audio engine.
    expect(fakeAudioEngine.unlock).toHaveBeenCalledTimes(1);
    expect(fakeAudioEngine.load).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Open Floor room k7x2mq" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("joins over the socket and uses the server's id for me", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");
    await screen.findByRole("grid", { name: "Shared grid" });
    const [join] = roomEmits();
    expect(join?.event).toBe(EVENTS.JOIN_ROOM);
    // The payload passes the server's own validation (6-digit hex color included).
    expect(JoinRoomSchema.parse(join?.payload)).toMatchObject({
      roomCode: "k7x2mq",
      nickname: "Arda",
      role: "player",
    });
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(roomEmits()[1]).toEqual({
      event: EVENTS.TOGGLE_STEP,
      payload: { gridId: "main", trackId: "kick", step: 0, value: true },
    });
    // The step's author is the server's id (selfId), shown in my color.
    act(() =>
      fakeSocket.serverEmit(EVENTS.STEP_CHANGED, {
        gridId: "main",
        trackId: "kick",
        step: 0,
        value: true,
        version: 1,
        by: "server-me",
      }),
    );
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the reconnecting banner while the connection is down", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");
    await screen.findByRole("grid", { name: "Shared grid" });
    act(() => fakeSocket.drop());
    expect(await screen.findByText(/reconnect/i)).toBeInTheDocument();
    act(() => fakeSocket.serverConnect());
    expect(await screen.findByText("Back online")).toBeInTheDocument();
    // Re-joined as the new user the server made for the new socket.
    expect(fakeSocket.emitted.filter((e) => e.event === EVENTS.JOIN_ROOM)).toHaveLength(2);
  });

  it("shows 'Tap to resume' in the studio when audio needs a gesture (#32)", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");
    await screen.findByRole("grid", { name: "Shared grid" });
    expect(screen.queryByRole("button", { name: "Tap to resume" })).not.toBeInTheDocument();

    act(() => fakeAudioEngine.setAudioState("needs-gesture"));
    fakeAudioEngine.resume.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Tap to resume" }));
    expect(fakeAudioEngine.resume).toHaveBeenCalledTimes(1);
    act(() => fakeAudioEngine.setAudioState("running"));
  });

  it("explains a refused join", async () => {
    fakeServer.refuse = { code: ERROR_CODES.ROOM_FULL, message: "Room is full" };
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    fireEvent.change(await screen.findByRole("textbox", { name: "Nickname" }), {
      target: { value: "Arda" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Join/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/player spot is taken/);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("textbox", { name: "Nickname" })).toBeInTheDocument();
  });

  it("leaves the room when the page goes away", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");
    await screen.findByRole("grid", { name: "Shared grid" });
    const before = fakeSocket.disconnectCalls;
    cleanup();
    expect(fakeSocket.disconnectCalls).toBe(before + 1);
    expect(fakeSocket.connected).toBe(false);
  });

  it("makes spectators read-only", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Jury", "spectator");

    expect(await screen.findByRole("grid", { name: "Shared grid" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Play" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("asks players, not spectators, to turn an upright phone (#61)", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Jury", "spectator");
    await screen.findByRole("grid", { name: "Shared grid" });
    expect(screen.queryByTestId("rotate-prompt")).not.toBeInTheDocument();
    cleanup();

    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await joinAs("Arda");
    await screen.findByRole("grid", { name: "Shared grid" });
    expect(screen.getByTestId("rotate-prompt")).toBeInTheDocument();
  });

  it("names the browser tab after the room (#61)", async () => {
    renderApp("/room/k7x2mq", createLocalRoomsApi());
    await screen.findByRole("textbox", { name: "Nickname" });
    expect(document.title).toBe("Open Floor room k7x2mq · Beatroom");
  });

  it("accepts room links typed in capitals", async () => {
    renderApp("/room/K7X2MQ", createLocalRoomsApi());
    expect(await screen.findByRole("heading", { name: "Join room k7x2mq" })).toBeInTheDocument();
  });

  it("says when the room doesn't exist", async () => {
    renderApp(
      "/room/zzzzzz",
      apiWith(() => Promise.resolve(null)),
    );
    expect(await screen.findByRole("heading", { name: "Room not found" })).toBeInTheDocument();
  });

  it("rejects malformed codes without asking the server", async () => {
    renderApp(
      "/room/NOT-A-CODE",
      apiWith(() => Promise.reject(new Error("should not be called"))),
    );
    expect(await screen.findByRole("heading", { name: "Room not found" })).toBeInTheDocument();
  });

  it("shows server errors", async () => {
    renderApp(
      "/room/k7x2mq",
      apiWith(() => Promise.reject(new RoomsApiError("Can't reach it."))),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach it.");
  });

  it("opens the match lobby in Duel rooms", async () => {
    fakeServer.mode = "duel";
    const duel: RoomInfo = { code: "k7x2mq", mode: "duel", players: 0, spectators: 0 };
    renderApp(
      "/room/k7x2mq",
      apiWith(() => Promise.resolve(duel)),
    );
    await joinAs("Arda");
    expect(await screen.findByRole("heading", { name: "Face-Off lobby" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /^Face-Off room / })).toBeInTheDocument();
  });

  it("opens the Chaos studio in Chaos rooms", async () => {
    fakeServer.mode = "chaos";
    const chaos: RoomInfo = { code: "k7x2mq", mode: "chaos", players: 0, spectators: 0 };
    renderApp(
      "/room/k7x2mq",
      apiWith(() => Promise.resolve(chaos)),
    );
    await joinAs("Arda");
    expect(await screen.findByRole("grid", { name: "Wild Card grid" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (yours)" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Wild Card room k7x2mq" }),
    ).toBeInTheDocument();
  });
});
