import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { JamView } from "./JamView";

const ME = { id: "me", nickname: "Arda", color: "rgb(255, 93, 115)", role: "player" as const };

function setup() {
  render(
    <MemoryRouter>
      <ToastProvider>
        <JamView roomCode="k7x2mq" me={ME} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("JamView", () => {
  it("composes the transport, the grid and the mixer", () => {
    setup();
    expect(screen.getByRole("toolbar", { name: "Transport" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Shared grid" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Track controls" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(6);
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
  });

  it("makes a beat: toggling a step colors it with my color", () => {
    setup();
    const cell = screen.getByRole("button", { name: "Kick, step 1" });
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect((cell.querySelector("span") as HTMLElement).style.backgroundColor).toBe(ME.color);
  });

  it("plays and stops with Space", () => {
    setup();
    fireEvent.keyDown(document.body, { key: " " });
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: " " });
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("changes BPM and track settings", () => {
    setup();
    const bpm = screen.getByRole("spinbutton", { name: "BPM" });
    fireEvent.change(bpm, { target: { value: "95" } });
    fireEvent.keyDown(bpm, { key: "Enter" });
    expect(bpm).toHaveValue(95);

    const snare = within(screen.getByRole("group", { name: "Snare" }));
    fireEvent.click(snare.getByRole("button", { name: "Mute" }));
    expect(snare.getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("rowheader", { name: "Snare (muted)" })).toBeInTheDocument();
  });
});
