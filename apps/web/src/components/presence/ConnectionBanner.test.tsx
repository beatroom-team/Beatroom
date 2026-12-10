import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToastProvider } from "../ui/Toast";
import { ConnectionBanner } from "./ConnectionBanner";
import type { ConnectionStatus } from "./presence";

function setup(status: ConnectionStatus) {
  const ui = (s: ConnectionStatus) => (
    <ToastProvider>
      <ConnectionBanner status={s} />
    </ToastProvider>
  );
  const { rerender } = render(ui(status));
  return (next: ConnectionStatus) => rerender(ui(next));
}

const banner = () => screen.queryByText("Connection lost. Reconnecting…");

describe("ConnectionBanner", () => {
  it("shows nothing while connected or first connecting", () => {
    const update = setup("connecting");
    expect(banner()).not.toBeInTheDocument();
    update("connected");
    expect(banner()).not.toBeInTheDocument();
  });

  it("announces reconnecting in a live region", () => {
    setup("reconnecting");
    expect(banner()).toBeInTheDocument();
    expect(banner()?.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it("hides the banner and toasts when the connection comes back", async () => {
    const update = setup("connected");
    update("reconnecting");
    expect(banner()).toBeInTheDocument();

    update("connected");
    expect(await screen.findByText("Back online")).toBeInTheDocument();
    await waitFor(() => expect(banner()).not.toBeInTheDocument());
  });

  it("doesn't toast on the first connect", () => {
    const update = setup("connecting");
    update("connected");
    expect(screen.queryByText("Back online")).not.toBeInTheDocument();
  });
});
