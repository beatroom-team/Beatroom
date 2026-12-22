import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, RouterProvider, createMemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { SLOW_CREATE_MS } from "../../landing/useDelayedFlag";
import { RoomsApiError, type RoomMode, type RoomsApi } from "../../net/roomsApi";
import { TestProviders } from "../../test/TestProviders";
import { reviewOf } from "../../test/reviewFixture";
import { Outcome, type OutcomeProps } from "./Outcome";

const row = (...authors: (string | null)[]) => [
  ...authors,
  ...Array<string | null>(16 - authors.length).fill(null),
];

function setup(overrides: Partial<OutcomeProps> = {}) {
  const props: OutcomeProps = {
    mode: "chaos",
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
    onExportWav: vi.fn(() => Promise.resolve(new Blob([], { type: "audio/wav" }))),
    ...overrides,
  };
  const view = render(
    <MemoryRouter>
      <TestProviders>
        <Outcome {...props} />
      </TestProviders>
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

  it("shows the beat review with every rating and its reason (#141)", () => {
    setup({ review: reviewOf("The groove is the star of this record.") });
    const panel = within(screen.getByRole("region", { name: "Beat review" }));
    expect(panel.getByText("The groove is the star of this record.")).toBeInTheDocument();
    expect(panel.getAllByRole("term").map((t) => t.textContent)).toEqual([
      "Groove",
      "Variety",
      "Melody",
      "Energy",
    ]);
    expect(panel.getAllByRole("definition").map((d) => d.textContent)).toEqual([
      "4 of 5Kick on 1 and 9, snare on 5 and 13, 0% of hits offbeat",
      "3 of 53 of 7 tracks active, 3 different patterns",
      "1 of 5No keys notes",
      "2 of 5Hi-hat on 8 of 32 steps at 96 BPM",
    ]);
  });

  it("leaves the review panel out when the server sent none", () => {
    setup();
    expect(screen.queryByRole("region", { name: "Beat review" })).not.toBeInTheDocument();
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
        <TestProviders>
          <Outcome {...props} playing={false} />
        </TestProviders>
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
    fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to the scores" }));
    expect(props.onExport).toHaveBeenCalledOnce();
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("exports a WAV of the record next to the JSON (#60)", async () => {
    const { props } = setup();
    const json = screen.getByRole("button", { name: "Export JSON" });
    const wav = screen.getByRole("button", { name: "Export WAV" });
    expect(json.nextElementSibling).toBe(wav);
    fireEvent.click(wav);
    await screen.findByRole("button", { name: "Export WAV" }); // done rendering
    expect(props.onExportWav).toHaveBeenCalledOnce();
    expect(props.onExport).not.toHaveBeenCalled();
  });

  it("offers the way home", () => {
    setup();
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });
});

describe("Outcome: New room (#139)", () => {
  /** The outcome screen on a room page, with a rooms API that answers when told to. */
  function setupRouted() {
    let answer: (value: { code: string }) => void = () => {};
    let fail: (error: Error) => void = () => {};
    const createRoom = vi.fn(
      (_mode: RoomMode) =>
        new Promise<{ code: string }>((resolve, reject) => {
          answer = resolve;
          fail = reject;
        }),
    );
    const api: RoomsApi = { createRoom, getRoom: () => Promise.resolve(null) };
    const props: OutcomeProps = {
      mode: "duel",
      record: { name: "Night Drive", bpm: 96, tracks: [], notes: [] },
      people: [],
      colorFor: () => "#fff",
      playheadStep: null,
      playing: false,
      canControl: false,
      onPlay: vi.fn(),
      onStop: vi.fn(),
      onExport: vi.fn(),
      onExportWav: vi.fn(() => Promise.resolve(new Blob())),
    };
    const router = createMemoryRouter(
      [
        { path: "/room/:code", element: <Outcome {...props} /> },
        { path: "/", element: <p>Landing</p> },
      ],
      { initialEntries: ["/room/aaaaaa"] },
    );
    render(
      <TestProviders api={api}>
        <RouterProvider router={router} />
      </TestProviders>,
    );
    return {
      router,
      createRoom,
      answer: (code: string) => answer({ code }),
      fail: (error: Error) => fail(error),
    };
  }

  it("starts a fresh room in the same mode and opens it", async () => {
    const { router, createRoom, answer } = setupRouted();
    fireEvent.click(screen.getByRole("button", { name: "New Face-Off room" }));

    expect(createRoom).toHaveBeenCalledExactlyOnceWith("duel");
    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();

    answer("k7x2mq");
    await waitFor(() => expect(router.state.location.pathname).toBe("/room/k7x2mq"));
  });

  it("says the server is waking up when creating is slow (#169)", async () => {
    vi.useFakeTimers();
    try {
      setupRouted();
      fireEvent.click(screen.getByRole("button", { name: "New Face-Off room" }));
      await act(() => vi.advanceTimersByTimeAsync(SLOW_CREATE_MS));
      expect(screen.getByRole("button", { name: "Waking up the server…" })).toBeDisabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("explains a failure and lets the user try again", async () => {
    const { router, fail } = setupRouted();
    fireEvent.click(screen.getByRole("button", { name: "New Face-Off room" }));
    fail(new RoomsApiError("Can't reach the Beatroom server."));

    expect(await screen.findByText("Can't reach the Beatroom server.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New Face-Off room" })).toBeEnabled();
    expect(router.state.location.pathname).toBe("/room/aaaaaa");
  });
});
