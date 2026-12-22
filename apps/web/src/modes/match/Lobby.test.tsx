import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Lobby } from "./Lobby";
import type { LobbyUser } from "./lobbyRules";

const ana: LobbyUser = { id: "ana", nickname: "Ana", color: "#f00", role: "player" };
const ben: LobbyUser = {
  id: "ben",
  nickname: "Ben",
  color: "#0f0",
  role: "player",
  side: "B",
  ready: true,
};
const jury: LobbyUser = { id: "jury", nickname: "Jury", color: "#00f", role: "spectator" };

function renderLobby(users: LobbyUser[], meId = "ana") {
  const onChooseSide = vi.fn();
  const onSetReady = vi.fn();
  render(
    <Lobby
      mode="duel"
      users={users}
      meId={meId}
      onChooseSide={onChooseSide}
      onSetReady={onSetReady}
    />,
  );
  return { onChooseSide, onSetReady };
}

describe("Lobby", () => {
  it("shows who sits where and who is ready", () => {
    renderLobby([{ ...ana, side: "A" }, ben, jury]);
    const sideA = screen.getByRole("region", { name: "Side A" });
    const sideB = screen.getByRole("region", { name: "Side B" });
    expect(within(sideA).getByText("Ana")).toBeInTheDocument();
    expect(within(sideA).getByText("Not ready")).toBeInTheDocument();
    expect(within(sideB).getByText("Ready")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Waiting for Ana to get ready");
    expect(screen.getByText("1 watching")).toBeInTheDocument();
  });

  it("lets a player pick a free side but not a full one", () => {
    const { onChooseSide } = renderLobby([ana, { ...ben, side: "A" }]);
    expect(screen.getByRole("button", { name: "Join side A" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Join side B" }));
    expect(onChooseSide).toHaveBeenCalledWith("B");
  });

  it("moves focus on to Ready once a side is taken (#61)", () => {
    const lobby = (me: LobbyUser) => (
      <Lobby mode="duel" users={[me, ben]} meId="ana" onChooseSide={vi.fn()} onSetReady={vi.fn()} />
    );
    const { rerender } = render(lobby(ana));
    screen.getByRole("button", { name: "Join side A" }).focus();
    rerender(lobby({ ...ana, side: "A" }));
    expect(screen.getByRole("button", { name: "Ready" })).toHaveFocus();
  });

  it("needs a side before Ready, then toggles it", () => {
    renderLobby([ana]);
    expect(screen.getByRole("button", { name: "Ready" })).toBeDisabled();

    const { onSetReady } = renderLobby([{ ...ana, side: "A", ready: true }]);
    const ready = screen.getAllByRole("button", { name: "Ready" }).at(-1)!;
    expect(ready).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(ready);
    expect(onSetReady).toHaveBeenCalledWith(false);
  });

  it("gives spectators the lobby without controls", () => {
    renderLobby([{ ...ana, side: "A" }, ben, jury], "jury");
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/You’re watching/)).toBeInTheDocument();
  });
});
