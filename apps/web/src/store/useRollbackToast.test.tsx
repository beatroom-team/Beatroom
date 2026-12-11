import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ToastProvider } from "../components/ui/Toast";
import { roomStore } from "./roomStore";
import { useRollbackToast } from "./useRollbackToast";

function Probe() {
  useRollbackToast();
  return null;
}

beforeEach(() => {
  roomStore.getState().enterRoom({
    code: "k7x2mq",
    mode: "jam",
    users: [{ id: "me", nickname: "Arda", color: "#fff", role: "player" }],
  });
});

describe("useRollbackToast", () => {
  it("shows a toast when the server refuses an edit", () => {
    render(
      <ToastProvider>
        <Probe />
      </ToastProvider>,
    );
    act(() => {
      roomStore.getState().toggleStep("main", "kick", 0, "me");
      roomStore.getState().receiveError({ code: "FORBIDDEN", message: "Spectators can't edit" });
    });
    expect(screen.getByText("Change undone: Spectators can't edit")).toBeInTheDocument();
    expect(roomStore.getState().grids.main!.tracks[0]!.pattern[0]).toBeNull();
  });
});
