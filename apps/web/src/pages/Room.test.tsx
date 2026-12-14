import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RoomsApiError, createLocalRoomsApi, type RoomInfo, type RoomsApi } from "../net/roomsApi";
import { fakeAudioEngine } from "../test/fakeAudioEngine";
import { renderApp } from "../test/renderApp";

// jsdom has no Web Audio: the gate gets the fake engine's unlock/load.
vi.mock("../audio", () => import("../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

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
    expect(screen.getByRole("heading", { level: 1, name: "Jam room k7x2mq" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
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
    const duel: RoomInfo = { code: "k7x2mq", mode: "duel", players: 0, spectators: 0 };
    renderApp(
      "/room/k7x2mq",
      apiWith(() => Promise.resolve(duel)),
    );
    await joinAs("Arda");
    expect(await screen.findByRole("heading", { name: "Duel lobby" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: /^Duel room / })).toBeInTheDocument();
  });

  it("opens the Chaos studio in Chaos rooms", async () => {
    const chaos: RoomInfo = { code: "k7x2mq", mode: "chaos", players: 0, spectators: 0 };
    renderApp(
      "/room/k7x2mq",
      apiWith(() => Promise.resolve(chaos)),
    );
    await joinAs("Arda");
    expect(await screen.findByRole("grid", { name: "Chaos grid" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (yours)" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Chaos room k7x2mq" }),
    ).toBeInTheDocument();
  });
});
