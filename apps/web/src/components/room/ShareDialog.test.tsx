import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../ui/Toast";
import { ShareDialog } from "./ShareDialog";

function setup() {
  render(
    <ToastProvider>
      <ShareDialog open onClose={() => {}} roomCode="k7x2mq" origin="https://beatroom.app" />
    </ToastProvider>,
  );
}

function mockClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
}

describe("ShareDialog", () => {
  afterEach(() => vi.restoreAllMocks());

  it("shows the room link and a QR code", async () => {
    setup();
    expect(screen.getByRole("dialog", { name: "Invite people" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Room link" })).toHaveValue(
      "https://beatroom.app/room/k7x2mq",
    );
    expect(await screen.findByTitle("QR code for room k7x2mq")).toBeInTheDocument();
  });

  it("copies the link", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    mockClipboard(writeText);
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));

    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("https://beatroom.app/room/k7x2mq");
  });

  it("explains when copying fails", async () => {
    mockClipboard(() => Promise.reject(new Error("denied")));
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(await screen.findByText(/Couldn't copy/)).toBeInTheDocument();
  });
});
