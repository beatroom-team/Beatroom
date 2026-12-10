import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RoomInfo } from "../../net/roomsApi";
import { PLAYER_COLORS } from "../ui/tokens";
import { JoinScreen } from "./JoinScreen";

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
});
