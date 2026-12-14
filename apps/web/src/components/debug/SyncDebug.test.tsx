import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SyncDebug } from "./SyncDebug";

vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));
// The overlay's own content is tested in SyncOverlay.test.tsx; here only whether it mounts.
vi.mock("./SyncOverlay", () => ({
  SyncOverlay: () => <aside aria-label="Sync debug" />,
}));

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SyncDebug />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("SyncDebug", () => {
  it("mounts the overlay in dev with ?debug=sync", async () => {
    vi.stubEnv("DEV", true);
    renderAt("/room/k7x2mq?debug=sync");
    expect(await screen.findByRole("complementary", { name: "Sync debug" })).toBeInTheDocument();
  });

  it("mounts nothing without the query flag", async () => {
    vi.stubEnv("DEV", true);
    renderAt("/room/k7x2mq");
    await Promise.resolve();
    expect(screen.queryByRole("complementary", { name: "Sync debug" })).not.toBeInTheDocument();
  });

  it("mounts nothing outside dev, even with the flag", async () => {
    vi.stubEnv("DEV", false);
    renderAt("/room/k7x2mq?debug=sync");
    await Promise.resolve();
    expect(screen.queryByRole("complementary", { name: "Sync debug" })).not.toBeInTheDocument();
  });
});
