import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { Outcome, type OutcomeProps } from "./Outcome";

const row = (...authors: (string | null)[]) => [
  ...authors,
  ...Array<string | null>(16 - authors.length).fill(null),
];

function setup(overrides: Partial<OutcomeProps> = {}) {
  const props: OutcomeProps = {
    modeName: "Wild Card",
    record: {
      name: "Night Drive",
      bpm: 96,
      tracks: [
        { id: "kick", pattern: row("u1", null, "u2") },
        { id: "snare", pattern: row(null, "u1") },
      ],
      notes: [{ step: 0, pitch: 60, by: "u2" }],
    },
    people: [
      { id: "u1", nickname: "Ana", color: "#e0805f" },
      { id: "u2", nickname: "Bo", color: "#7fb7a4" },
    ],
    colorFor: () => "#fff",
    playheadStep: null,
    playing: false,
    canControl: true,
    onPlay: vi.fn(),
    onStop: vi.fn(),
    onExport: vi.fn(),
    ...overrides,
  };
  const view = render(
    <MemoryRouter>
      <Outcome {...props} />
    </MemoryRouter>,
  );
  return { props, ...view };
}

describe("Outcome", () => {
  it("shows the record name, mode, BPM and who played on it", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Night Drive" })).toBeInTheDocument();
    expect(screen.getByText("Wild Card · 96 BPM")).toBeInTheDocument();
    const credits = within(screen.getByRole("list", { name: "Played on this record" }));
    expect(credits.getByText("Ana").parentElement).toHaveTextContent("Ana · 2 steps");
    expect(credits.getByText("Bo").parentElement).toHaveTextContent("Bo · 1 step, 1 note");
  });

  it("prints the record on its DJ sleeve, the same one for the same beat (#140)", () => {
    const { unmount } = setup();
    const label = screen
      .getByRole("img", { name: /^Record sleeve for Night Drive, catalog BR-\d{4}$/ })
      .getAttribute("aria-label");
    unmount();
    setup();
    expect(screen.getByRole("img", { name: /^Record sleeve for Night Drive/ })).toHaveAttribute(
      "aria-label",
      label,
    );
  });

  it("shows the final beat read-only, with the keys when there are notes", () => {
    setup();
    expect(screen.getByRole("grid", { name: "Night Drive, drums" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    expect(screen.getByRole("grid", { name: "Night Drive, keys" })).toBeInTheDocument();
  });

  it("hides the keys when nobody played a note", () => {
    setup({
      record: {
        name: "Drums only",
        bpm: 120,
        tracks: [{ id: "kick", pattern: row("u1") }],
        notes: [],
      },
    });
    expect(screen.queryByRole("grid", { name: "Drums only, keys" })).not.toBeInTheDocument();
  });

  it("starts the loop once when a player opens it", () => {
    const { props, rerender } = setup();
    expect(props.onPlay).toHaveBeenCalledOnce();
    rerender(
      <MemoryRouter>
        <Outcome {...props} playing={false} />
      </MemoryRouter>,
    );
    expect(props.onPlay).toHaveBeenCalledOnce();
  });

  it("does not restart a loop that is already playing", () => {
    const { props } = setup({ playing: true });
    expect(props.onPlay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(props.onStop).toHaveBeenCalledOnce();
  });

  it("lets spectators listen without controlling the loop", () => {
    const { props } = setup({ canControl: false, playing: true });
    expect(props.onPlay).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.getByText("Playing for the room")).toBeInTheDocument();
  });

  it("exports the beat and goes back to the scores", () => {
    const onBack = vi.fn();
    const { props } = setup({ onBack });
    fireEvent.click(screen.getByRole("button", { name: "Export beat" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to the scores" }));
    expect(props.onExport).toHaveBeenCalledOnce();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("offers a new room and the way home", () => {
    setup();
    expect(screen.getByRole("link", { name: "Start a new room" })).toHaveAttribute(
      "href",
      "/#start",
    );
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });
});
