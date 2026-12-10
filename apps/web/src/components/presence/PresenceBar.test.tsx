import { render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PresenceBar } from "./PresenceBar";
import type { PresenceUser } from "./presence";

const users: PresenceUser[] = [
  { id: "emir", nickname: "Emir", color: "#22d3ee", role: "player" },
  { id: "me", nickname: "Arda", color: "#ff5d73", role: "player" },
  { id: "j1", nickname: "Jury 1", color: "#fff", role: "spectator" },
  { id: "j2", nickname: "Jury 2", color: "#fff", role: "spectator" },
];

const players = () => within(screen.getByRole("list", { name: "Players" }));

describe("PresenceBar", () => {
  it("shows players as avatars, me first and labelled", () => {
    render(<PresenceBar users={users} meId="me" />);
    const avatars = players().getAllByRole("img");
    expect(avatars.map((a) => a.getAttribute("aria-label"))).toEqual(["Arda (you)", "Emir"]);
  });

  it("shows spectators as a count, with their names for screen readers", () => {
    render(<PresenceBar users={users} meId="me" />);
    const group = screen.getByRole("group", { name: "People in the room" });
    expect(group).toHaveTextContent("2 watching");
    expect(group).toHaveTextContent("Spectators: Jury 1, Jury 2");
    expect(players().queryByRole("img", { name: "Jury 1" })).not.toBeInTheDocument();
  });

  it("says when no one is watching", () => {
    render(<PresenceBar users={users.slice(0, 2)} meId="me" />);
    expect(screen.getByText("No one watching")).toBeInTheDocument();
  });

  it("adds and removes avatars as people join and leave", async () => {
    const { rerender } = render(<PresenceBar users={users.slice(1, 2)} meId="me" />);
    expect(players().getAllByRole("img")).toHaveLength(1);

    rerender(<PresenceBar users={users} meId="me" />);
    expect(players().getByRole("img", { name: "Emir" })).toBeInTheDocument();

    rerender(<PresenceBar users={users.slice(1)} meId="me" />);
    // The leave animation runs before the avatar is removed.
    await waitFor(() =>
      expect(players().queryByRole("img", { name: "Emir" })).not.toBeInTheDocument(),
    );
  });
});
