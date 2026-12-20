import { createEmptyGrid, type MatchDetail, type Score } from "@beatroom/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ProfileApiError, type ProfileApi } from "../net/profileApi";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore, createLocalAuthApi } from "../store/authStore";
import { memoryStorage } from "../test/memoryStorage";
import { MatchPage } from "./MatchPage";

const score = (final: number): Score => ({
  groove: 20,
  density: 15,
  syncopation: 10,
  variety: 12,
  theme: 18,
  algorithm: 75,
  vote: 60,
  final,
});

const detail = (): MatchDetail => {
  const a = createEmptyGrid();
  a.tracks[0]!.pattern[0] = "u1";
  return {
    id: "m1",
    mode: "duel",
    theme: { title: "Late-night lo-fi", bpm: 90 },
    playedAt: Date.UTC(2026, 11, 1, 20),
    winner: "A",
    votes: { A: 3, B: 1 },
    judgeComment: "Tight hats.",
    sides: {
      A: {
        players: ["Kit"],
        accounts: [{ username: "kit", displayName: "Kit" }],
        finalGrid: a,
        score: score(72),
        ratingChange: 16,
      },
      B: {
        players: ["Amy"],
        accounts: [],
        finalGrid: createEmptyGrid(),
        score: score(58),
        ratingChange: null,
      },
    },
  };
};

function setup(match: ProfileApi["match"]) {
  render(
    <MemoryRouter initialEntries={["/matches/m1"]}>
      <AuthProvider store={createAuthStore(createLocalAuthApi(), memoryStorage())}>
        <Routes>
          <Route path="/matches/:id" element={<MatchPage api={{ match }} />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("MatchPage (#176)", () => {
  it("shows the theme, winner, both sides' scores and read-only grids", async () => {
    const match = vi.fn<ProfileApi["match"]>().mockResolvedValue(detail());
    setup(match);
    expect(await screen.findByRole("heading", { name: "Late-night lo-fi" })).toBeInTheDocument();
    expect(match).toHaveBeenCalledWith("m1");
    expect(screen.getByText("“Tight hats.”")).toBeInTheDocument();
    const [a, b] = screen.getAllByRole("region");
    expect(within(a!).getByText("72")).toBeInTheDocument();
    expect(within(a!).getByText("Winner")).toBeInTheDocument();
    expect(within(a!).getByRole("link", { name: "Kit" })).toHaveAttribute("href", "/u/kit");
    expect(within(a!).getByText("+16")).toBeInTheDocument();
    expect(within(b!).getByText("58")).toBeInTheDocument();
    expect(within(b!).getByText("Amy")).toBeInTheDocument();
    expect(within(a!).getByText("20/25")).toBeInTheDocument();
  });

  it("says when the match doesn't exist", async () => {
    setup(() => Promise.resolve(null));
    expect(await screen.findByText(/doesn’t exist/)).toBeInTheDocument();
  });

  it("offers a retry after an error", async () => {
    const match = vi
      .fn<ProfileApi["match"]>()
      .mockRejectedValueOnce(new ProfileApiError("Can't reach the Beatroom server."))
      .mockResolvedValue(detail());
    setup(match);
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Late-night lo-fi" })).toBeInTheDocument();
  });
});
