import type { LeaderboardEntry, LeaderboardResponse, RatedMode } from "@beatroom/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { LeaderboardApiError, type LeaderboardApi } from "../net/leaderboardApi";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore, createLocalAuthApi } from "../store/authStore";
import { memoryStorage } from "../test/memoryStorage";
import { Leaderboard } from "./Leaderboard";

const entry = (rank: number, username: string, rating: number): LeaderboardEntry => ({
  rank,
  username,
  displayName: username,
  color: "#e0805f",
  avatar: { kind: "initials" },
  rating,
  wins: 4,
  losses: 1,
  played: 5,
});

const response = (
  mode: RatedMode,
  over: Partial<LeaderboardResponse> = {},
): LeaderboardResponse => ({
  mode,
  entries: [entry(1, "ace", 1100), entry(2, "bee", 1050)],
  me: null,
  ...over,
});

async function setup(api: LeaderboardApi, signedInAs?: string) {
  const authApi = createLocalAuthApi();
  const auth = createAuthStore(authApi, memoryStorage());
  if (signedInAs) await auth.getState().signUp({ username: signedInAs, password: "correct horse" });
  render(
    <MemoryRouter>
      <AuthProvider store={auth}>
        <Leaderboard api={api} />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("Leaderboard page (#175)", () => {
  it("lists Face-Off players by rank and switches to Tag Team", async () => {
    const get = vi.fn((mode: RatedMode) =>
      Promise.resolve(
        mode === "duel" ? response("duel") : response("team", { entries: [entry(1, "tag", 1200)] }),
      ),
    );
    await setup({ get });

    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(rows().map((r) => r.textContent)).toEqual([
      expect.stringContaining("ace"),
      expect.stringContaining("bee"),
    ]);
    expect(rows()[0]).toHaveTextContent("1100");
    expect(rows()[0]).toHaveTextContent("4–1");

    fireEvent.click(screen.getByRole("tab", { name: "Tag Team" }));
    expect(await screen.findByText("tag")).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith("team");
  });

  it("highlights the signed-in player's row", async () => {
    await setup({ get: () => Promise.resolve(response("duel")) }, "bee");
    await screen.findByRole("table");
    const mine = rows().find((r) => r.getAttribute("aria-current") === "true");
    expect(mine).toHaveTextContent("bee");
    expect(mine).toHaveTextContent("(you)");
  });

  it("pins the signed-in player's rank below the list when they are outside it", async () => {
    const me = { rank: 73, entry: entry(73, "kit", 990) };
    await setup({ get: () => Promise.resolve(response("duel", { me })) }, "kit");
    await screen.findByRole("table");
    const last = rows().at(-1);
    expect(last).toHaveTextContent("73");
    expect(last).toHaveAttribute("aria-current", "true");
  });

  it("tells a provisional player how many matches are left", async () => {
    await setup(
      { get: () => Promise.resolve(response("duel", { me: { provisional: true, played: 1 } })) },
      "kit",
    );
    expect(await screen.findByText(/played 1 of 3 rated matches/)).toHaveTextContent("2 more");
  });

  it("invites a guest to sign in", async () => {
    await setup({ get: () => Promise.resolve(response("duel")) });
    expect(await screen.findByText(/Sign in and play Face-Off/)).toBeInTheDocument();
  });

  it("says when nobody is ranked yet", async () => {
    await setup({ get: () => Promise.resolve(response("duel", { entries: [] })) });
    expect(await screen.findByText(/No one is ranked in Face-Off yet/)).toBeInTheDocument();
  });

  it("shows an error and retries", async () => {
    const get = vi
      .fn<LeaderboardApi["get"]>()
      .mockRejectedValueOnce(new LeaderboardApiError("Can't reach the Beatroom server."))
      .mockResolvedValue(response("duel"));
    await setup({ get });

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });
});
