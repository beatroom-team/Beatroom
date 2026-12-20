import type { MatchHistoryItem, PublicProfile } from "@beatroom/shared";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { ProfileApiError, type ProfileApi } from "../net/profileApi";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore, createLocalAuthApi } from "../store/authStore";
import { memoryStorage } from "../test/memoryStorage";
import { MyProfile, Profile } from "./Profile";

const profile = (over: Partial<PublicProfile> = {}): PublicProfile => ({
  username: "kit",
  displayName: "kit",
  color: "#e0805f",
  avatar: { kind: "initials" },
  bio: "",
  createdAt: Date.UTC(2026, 5, 1),
  stats: {},
  ...over,
});

const empty = { items: [], page: 0, hasMore: false };
const withDefaults = (api: Partial<ProfileApi>): ProfileApi => ({
  get: () => Promise.resolve(null),
  matches: () => Promise.resolve(empty),
  records: () => Promise.resolve(empty),
  match: () => Promise.resolve(null),
  ...api,
});

async function setup(path: string, partial: Partial<ProfileApi>, signInAs?: string) {
  const api = withDefaults(partial);
  const authApi = createLocalAuthApi();
  const store = createAuthStore(authApi, memoryStorage());
  if (signInAs) await store.getState().signUp({ username: signInAs, password: "correct horse" });
  render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider store={store}>
        <Routes>
          <Route path="/u/:username" element={<Profile api={api} />} />
          <Route path="/profile" element={<MyProfile />} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
  return { store, authApi };
}

describe("Profile page (#176)", () => {
  it("shows a player's details and ratings, with no Edit for someone else", async () => {
    const get = vi.fn<ProfileApi["get"]>(() =>
      Promise.resolve(
        profile({
          displayName: "DJ Kit",
          bio: "Hats on every step.",
          stats: { duel: { rating: 1100, wins: 4, losses: 1, played: 5, rank: 2 } },
        }),
      ),
    );
    await setup("/u/kit", { get }, "amy");
    expect(await screen.findByRole("heading", { name: "DJ Kit" })).toBeInTheDocument();
    expect(screen.getByText("Hats on every step.")).toBeInTheDocument();
    expect(screen.getByText("1100")).toBeInTheDocument();
    expect(screen.getByText(/Rank #2/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit profile" })).not.toBeInTheDocument();
    expect(get).toHaveBeenCalledWith("kit");
  });

  it("says when a player has no rated matches", async () => {
    await setup("/u/kit", { get: () => Promise.resolve(profile()) });
    expect(await screen.findByText(/No rated matches yet/)).toBeInTheDocument();
  });

  it("says when there is no such player", async () => {
    await setup("/u/ghost", { get: () => Promise.resolve(null) });
    expect(await screen.findByText(/no player called @ghost/)).toBeInTheDocument();
  });

  it("offers a retry after an error", async () => {
    const get = vi
      .fn<ProfileApi["get"]>()
      .mockRejectedValueOnce(new ProfileApiError("Can't reach the Beatroom server."))
      .mockResolvedValue(profile());
    await setup("/u/kit", { get });
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "kit" })).toBeInTheDocument();
  });

  it("lets you edit your own profile and saves only what changed", async () => {
    const { store, authApi } = await setup(
      "/u/kit",
      { get: () => Promise.resolve(profile()) },
      "kit",
    );
    const update = vi.spyOn(authApi, "updateProfile");
    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    fireEvent.click(screen.getByRole("radio", { name: "Vinyl" }));
    fireEvent.change(screen.getByLabelText("Bio"), { target: { value: "  hello  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(store.getState().account).toMatchObject({
        avatar: { kind: "preset", id: "vinyl" },
        bio: "hello",
        displayName: "kit",
      }),
    );
    expect(update).toHaveBeenCalledWith(expect.any(String), {
      avatar: { kind: "preset", id: "vinyl" },
      bio: "hello",
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("rejects an empty display name without saving", async () => {
    const { store } = await setup("/u/kit", { get: () => Promise.resolve(profile()) }, "kit");
    fireEvent.click(await screen.findByRole("button", { name: "Edit profile" }));
    fireEvent.change(screen.getByLabelText("Display name"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Pick a display name");
    expect(store.getState().account?.displayName).toBe("kit");
  });
});

describe("/profile (#176)", () => {
  it("asks guests to sign in", async () => {
    await setup("/profile", { get: () => Promise.resolve(null) });
    expect(screen.getByText(/Sign in to set up your profile/)).toBeInTheDocument();
  });

  it("sends a signed-in player to their own page", async () => {
    await setup("/profile", { get: () => Promise.resolve(profile()) }, "kit");
    expect(await screen.findByRole("heading", { name: "kit" })).toBeInTheDocument();
  });
});

const historyItem = (id: string, over: Partial<MatchHistoryItem> = {}): MatchHistoryItem => ({
  id,
  mode: "duel",
  themeTitle: `Theme ${id}`,
  playedAt: Date.UTC(2026, 11, 1),
  side: "A",
  won: true,
  finals: { A: 72, B: 58 },
  ratingChange: 16,
  sides: {
    A: { players: ["kit"], accounts: [{ username: "kit", displayName: "kit" }] },
    B: { players: ["Amy"], accounts: [{ username: "amy", displayName: "Amy" }] },
  },
  ...over,
});

describe("Profile history (#176)", () => {
  it("lists matches with the result, score and rating change, and loads more", async () => {
    const matches = vi
      .fn<ProfileApi["matches"]>()
      .mockResolvedValueOnce({ items: [historyItem("m2")], page: 0, hasMore: true })
      .mockResolvedValueOnce({
        items: [historyItem("m1", { won: false, side: "B", ratingChange: null })],
        page: 1,
        hasMore: false,
      });
    await setup("/u/kit", { get: () => Promise.resolve(profile()), matches });
    const first = await screen.findByRole("link", { name: /Won Face-Off, Theme m2/ });
    expect(first).toHaveAttribute("href", "/matches/m2");
    expect(first).toHaveTextContent("72–58");
    expect(first).toHaveTextContent("+16");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    const second = await screen.findByRole("link", { name: /Lost Face-Off, Theme m1/ });
    expect(second).toHaveTextContent("58–72");
    expect(second).toHaveTextContent("Unrated");
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    expect(matches).toHaveBeenNthCalledWith(2, "kit", 1);
  });

  it("shows records on their tab, linking to the room", async () => {
    const records = vi.fn<ProfileApi["records"]>().mockResolvedValue({
      items: [{ code: "abc123", name: "Night Drive", mode: "chaos", finishedAt: 1 }],
      page: 0,
      hasMore: false,
    });
    await setup("/u/kit", { get: () => Promise.resolve(profile()), records });
    expect(await screen.findByText(/No Face-Off or Tag Team matches yet/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Records" }));
    expect(await screen.findByRole("link", { name: /Night Drive/ })).toHaveAttribute(
      "href",
      "/room/abc123",
    );
  });

  it("offers a retry when the history fails", async () => {
    const matches = vi
      .fn<ProfileApi["matches"]>()
      .mockRejectedValueOnce(new ProfileApiError("Couldn't load matches (HTTP 500)."))
      .mockResolvedValue({ items: [historyItem("m1")], page: 0, hasMore: false });
    await setup("/u/kit", { get: () => Promise.resolve(profile()), matches });
    expect(await screen.findByText(/Couldn't load matches/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /Theme m1/ })).toBeInTheDocument();
  });
});
