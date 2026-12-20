import type { PublicProfile } from "@beatroom/shared";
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

async function setup(path: string, api: ProfileApi, signInAs?: string) {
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
