import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./Toast";

function Trigger() {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show("Room code copied", "success")}>
      Copy
    </button>
  );
}

describe("Toast", () => {
  it("announces a toast in a polite live region", () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(screen.getByRole("status")).toHaveTextContent("Room code copied");
  });

  it("auto-dismisses after the duration", async () => {
    render(
      <ToastProvider durationMs={20}>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(screen.getByRole("status")).toHaveTextContent("Room code copied");
    // Waits for the dismiss timer and the exit animation.
    await waitFor(() =>
      expect(screen.getByRole("status")).not.toHaveTextContent("Room code copied"),
    );
  });

  it("can be dismissed manually", async () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).not.toHaveTextContent("Room code copied"),
    );
  });

  it("throws outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow("useToast must be used inside <ToastProvider>");
  });
});
