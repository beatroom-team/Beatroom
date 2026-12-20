import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "./routes";

// AppLayout talks to the real rooms endpoints: answer them here, never over the network.
const requests: string[] = [];
beforeEach(() => {
  vi.stubEnv("VITE_SERVER_URL", "http://localhost:3001");
  vi.stubGlobal("fetch", (url: string) => {
    requests.push(url);
    const room = { exists: true, mode: "jam", players: 0, spectators: 0 };
    return Promise.resolve(new Response(JSON.stringify(room), { status: 200 }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  requests.length = 0;
});

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe("routes", () => {
  it("renders the Landing page at /", () => {
    renderAt("/");
    expect(
      screen.getByRole("heading", { level: 1, name: "Make the beat.Together." }),
    ).toBeInTheDocument();
  });

  it("renders the join screen for the room at /room/:code", async () => {
    renderAt("/room/k7x2mq");
    expect(await screen.findByRole("heading", { name: "Join room k7x2mq" })).toBeInTheDocument();
    expect(requests).toEqual(["http://localhost:3001/api/rooms/k7x2mq"]);
  });

  it("renders the leaderboard at /leaderboard (#175)", async () => {
    renderAt("/leaderboard");
    expect(screen.getByRole("heading", { level: 1, name: "Leaderboard" })).toBeInTheDocument();
    await screen.findByRole("alert"); // the stubbed fetch answers with a room, not a leaderboard
    expect(requests).toEqual(["http://localhost:3001/api/leaderboard?mode=duel"]);
  });

  it("renders a profile at /u/:username (#176)", async () => {
    renderAt("/u/kit");
    await screen.findByRole("alert"); // the stubbed fetch answers with a room, not a profile
    expect(requests).toEqual(["http://localhost:3001/api/users/kit"]);
  });

  it("renders a match at /matches/:id (#176)", async () => {
    renderAt("/matches/m1");
    await screen.findByRole("alert"); // the stubbed fetch answers with a room, not a match
    expect(requests).toEqual(["http://localhost:3001/api/matches/m1"]);
  });

  it("lazy-loads the component gallery at /dev/components", async () => {
    renderAt("/dev/components");
    // The gallery is a big lazy chunk (32-step grids and piano rolls): on a busy CI runner
    // its import and first render can take longer than findBy's default 1 s.
    expect(
      await screen.findByRole("heading", { name: "Components" }, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });

  it("renders Not found for unknown paths", () => {
    renderAt("/nope");
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
