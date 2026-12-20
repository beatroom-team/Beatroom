import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RoomInfo } from "../../net/roomsApi";
import { PLAYER_COLORS } from "../ui/tokens";
import { JoinScreen } from "./JoinScreen";
import type { JoinIdentity } from "./join";

const room = (players = 0): RoomInfo => ({ code: "k7x2mq", mode: "jam", players, spectators: 2 });

function setup(players = 0) {
  const onJoin = vi.fn();
  render(<JoinScreen room={room(players)} onJoin={onJoin} createId={() => "id-1"} />);
  return onJoin;
}

describe("JoinScreen", () => {
  it("shows the room, its mode and counts", () => {
    setup(1);
    expect(screen.getByRole("heading", { name: "Join room k7x2mq" })).toBeInTheDocument();
    expect(screen.getByText("1/2 players · 2 watching")).toBeInTheDocument();
  });

  it("requires a nickname", () => {
    const onJoin = setup();
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));
    expect(onJoin).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox", { name: "Nickname" })).toHaveAccessibleDescription(
      "Pick a nickname.",
    );
  });

  it("joins with the trimmed nickname, picked color and role", () => {
    const onJoin = setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Nickname" }), {
      target: { value: "  dj kat " },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Cyan" }));
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));

    expect(onJoin).toHaveBeenCalledWith({
      id: "id-1",
      nickname: "dj kat",
      color: PLAYER_COLORS[1],
      role: "player",
    });
  });

  it("can join as a spectator", () => {
    const onJoin = setup();
    fireEvent.change(screen.getByRole("textbox", { name: "Nickname" }), {
      target: { value: "Jury" },
    });
    fireEvent.click(screen.getByRole("radio", { name: /Spectator/ }));
    fireEvent.click(screen.getByRole("button", { name: "Join as spectator" }));
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ role: "spectator" }));
  });

  it("offers only spectator when the room is full", () => {
    setup(2);
    expect(screen.getByRole("status")).toHaveTextContent("All player slots are taken");
    expect(screen.getByRole("radio", { name: /Player/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /Spectator/ })).toBeChecked();
  });

  describe("on a plain-http LAN address (#153)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("joins with a valid UUID when crypto has no randomUUID", () => {
      // Not a secure context: getRandomValues exists, randomUUID does not.
      const real = globalThis.crypto;
      vi.stubGlobal("crypto", {
        getRandomValues: (array: Uint8Array<ArrayBuffer>) => real.getRandomValues(array),
      });
      expect("randomUUID" in globalThis.crypto).toBe(false);
      const onJoin = vi.fn<(identity: JoinIdentity) => void>();
      render(<JoinScreen room={room()} onJoin={onJoin} />);
      fireEvent.change(screen.getByRole("textbox", { name: "Nickname" }), {
        target: { value: "Arda" },
      });

      expect(() =>
        fireEvent.click(screen.getByRole("button", { name: "Join room" })),
      ).not.toThrow();
      expect(onJoin).toHaveBeenCalledTimes(1);
      expect(onJoin.mock.calls[0]?.[0]).toMatchObject({ nickname: "Arda" });
      expect(onJoin.mock.calls[0]?.[0].id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    });
  });

  it("prefills the signed-in account's name and color (#174)", () => {
    const onJoin = vi.fn();
    render(
      <JoinScreen
        room={room()}
        onJoin={onJoin}
        createId={() => "id-1"}
        account={{
          id: "a1",
          username: "kit",
          displayName: "kit",
          color: PLAYER_COLORS[2],
          createdAt: 0,
          avatar: { kind: "initials" },
          bio: "",
        }}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Nickname" })).toHaveValue("kit");
    expect(screen.getByText("Signed in as")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Join room" }));
    expect(onJoin).toHaveBeenCalledWith(
      expect.objectContaining({ nickname: "kit", color: PLAYER_COLORS[2] }),
    );
  });
});
