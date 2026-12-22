import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StudioGate } from "./StudioGate";

/** A promise you resolve or reject from the test. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup() {
  const unlockCall = deferred();
  const loadCall = deferred();
  let report: (fraction: number) => void = () => {};
  const unlock = vi.fn(() => unlockCall.promise);
  const load = vi.fn((onProgress: (fraction: number) => void) => {
    report = onProgress;
    return loadCall.promise;
  });
  render(
    <StudioGate roomCode="k7x2mq" mode="Jam" unlock={unlock} load={load}>
      <p>Studio</p>
    </StudioGate>,
  );
  return { unlock, load, unlockCall, loadCall, progress: (f: number) => report(f) };
}

const enterButton = () => screen.getByRole("button", { name: "Enter studio" });

describe("StudioGate", () => {
  it("shows the room and an Enter studio button, not the studio", () => {
    setup();
    expect(screen.getByRole("heading", { name: "Room k7x2mq" })).toBeInTheDocument();
    expect(enterButton()).toBeInTheDocument();
    expect(screen.queryByText("Studio")).not.toBeInTheDocument();
  });

  it("unlocks inside the click, before any await (Safari/iOS)", async () => {
    const { unlock, load } = setup();
    fireEvent.click(enterButton());
    expect(unlock).toHaveBeenCalledOnce();
    expect(load).not.toHaveBeenCalled();
    // The loading view fades in after the button fades out.
    expect(await screen.findByText("Starting audio…")).toBeInTheDocument();
  });

  it("loads with progress, then shows the studio", async () => {
    const { unlockCall, loadCall, progress } = setup();
    fireEvent.click(enterButton());
    unlockCall.resolve();

    const bar = await screen.findByRole("progressbar", { name: "Loading sounds" });
    act(() => progress(0.5));
    expect(bar).toHaveAttribute("aria-valuenow", "50");

    loadCall.resolve();
    expect(await screen.findByText("Studio")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("keeps focus on the way in: the Enter button, then the studio (#61)", async () => {
    const { unlockCall, loadCall } = setup();
    expect(enterButton()).toHaveFocus();
    fireEvent.click(enterButton());
    unlockCall.resolve();
    loadCall.resolve();
    expect(await screen.findByRole("group", { name: "Jam studio" })).toHaveFocus();
  });

  it("ignores double clicks while starting", () => {
    const { unlock } = setup();
    const button = enterButton();
    fireEvent.click(button);
    fireEvent.click(button);
    expect(unlock).toHaveBeenCalledOnce();
  });

  it("shows an error and retries", async () => {
    const { unlock, unlockCall } = setup();
    fireEvent.click(enterButton());
    unlockCall.reject(new Error("Audio is blocked"));

    expect(await screen.findByRole("alert")).toHaveTextContent("Audio is blocked");
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(unlock).toHaveBeenCalledTimes(2);
  });

  it("treats a synchronous throw from unlock as a failure", async () => {
    render(
      <StudioGate
        roomCode="abc"
        mode="Jam"
        unlock={() => {
          throw new Error("No AudioContext");
        }}
        load={() => Promise.resolve()}
      >
        <p>Studio</p>
      </StudioGate>,
    );
    fireEvent.click(enterButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("No AudioContext");
  });
});
