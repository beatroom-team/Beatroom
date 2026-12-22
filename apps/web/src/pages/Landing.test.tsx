import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SLOW_CREATE_MS } from "../landing/useDelayedFlag";
import { RoomsApiError, createLocalRoomsApi, type RoomsApi } from "../net/roomsApi";
import { renderApp } from "../test/renderApp";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));
afterEach(() => {
  motion.reduce = false;
});

describe("Landing", () => {
  it.each([true, false])("animates the story copy unless motion is reduced (%s, #61)", (reduce) => {
    motion.reduce = reduce;
    renderApp("/", createLocalRoomsApi());
    // The second chapter has not arrived yet, so its copy waits blurred.
    const body = within(screen.getByRole("main")).getByText(/^Every step someone lights/);
    expect(body.style.filter === "").toBe(reduce);
  });

  it.each([
    ["December", new Date(2026, 11, 23), true],
    ["July", new Date(2026, 6, 4), false],
  ])("has the tree and the snow pile only in winter (%s)", (_, date, shown) => {
    vi.useFakeTimers({ now: date, toFake: ["Date"] });
    try {
      renderApp("/", createLocalRoomsApi());
      expect(screen.queryByTestId("christmas-tree") !== null).toBe(shown);
      expect(screen.queryByTestId("snow-pile") !== null).toBe(shown);
    } finally {
      vi.useRealTimers();
    }
  });

  it("creates a room with the picked mode and opens it", async () => {
    const api = createLocalRoomsApi(() => 0);
    const createRoom = vi.spyOn(api, "createRoom");
    const router = renderApp("/", api);

    fireEvent.click(screen.getByRole("radio", { name: /Face-Off/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/room/aaaaaa"));
    expect(createRoom).toHaveBeenCalledWith("duel");
  });

  it("wakes the server as soon as the page opens, before any click (#168)", () => {
    const wake = vi.fn();
    renderApp("/", { ...createLocalRoomsApi(), wake });
    expect(wake).toHaveBeenCalled();
  });

  it("defaults to Open Floor (jam) and lists all four modes", () => {
    renderApp("/", createLocalRoomsApi());
    const modes = screen.getAllByRole("radio");
    expect(modes).toHaveLength(4);
    expect(screen.getByRole("radio", { name: /Open Floor/ })).toBeChecked();
  });

  it("shows an error toast when the room can't be created", async () => {
    const api: RoomsApi = {
      createRoom: () => Promise.reject(new RoomsApiError("Can't reach the Beatroom server.")),
      getRoom: () => Promise.resolve(null),
    };
    renderApp("/", api);
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findByText("Can't reach the Beatroom server.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create room" })).toBeEnabled();
  });

  it("explains a slow creation as a waking server, then opens the room (#169)", async () => {
    vi.useFakeTimers();
    try {
      let answer: (value: { code: string }) => void = () => {};
      const api: RoomsApi = {
        createRoom: () => new Promise((resolve) => (answer = resolve)),
        getRoom: () => Promise.resolve(null),
      };
      const router = renderApp("/", api);
      fireEvent.click(screen.getByRole("button", { name: "Create room" }));

      expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
      expect(screen.queryByText(/naps when nobody is around/)).not.toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(SLOW_CREATE_MS));
      expect(screen.getByRole("button", { name: "Waking up the server…" })).toBeDisabled();
      expect(screen.getByText(/naps when nobody is around/)).toHaveAttribute("role", "status");

      await act(async () => {
        answer({ code: "k7x2mq" });
        await vi.runOnlyPendingTimersAsync();
      });
      expect(router.state.location.pathname).toBe("/room/k7x2mq");
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the waking message when creation fails, so the user can retry", async () => {
    vi.useFakeTimers();
    try {
      let fail: (error: Error) => void = () => {};
      const api: RoomsApi = {
        createRoom: () => new Promise((_resolve, reject) => (fail = reject)),
        getRoom: () => Promise.resolve(null),
      };
      renderApp("/", api);
      fireEvent.click(screen.getByRole("button", { name: "Create room" }));
      await act(() => vi.advanceTimersByTimeAsync(SLOW_CREATE_MS));
      expect(screen.getByRole("button", { name: "Waking up the server…" })).toBeInTheDocument();

      await act(async () => {
        fail(new RoomsApiError("The Beatroom server took too long to answer. Try again."));
        await vi.runOnlyPendingTimersAsync();
      });
      expect(screen.getByRole("button", { name: "Create room" })).toBeEnabled();
      expect(screen.queryByText(/naps when nobody is around/)).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("joins by code or pasted link", async () => {
    const router = renderApp("/", createLocalRoomsApi());
    const field = screen.getByRole("textbox", { name: "Room code or link" });

    fireEvent.change(field, { target: { value: "https://beatroom.app/room/K7X2MQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/room/k7x2mq"));
  });

  it("explains an invalid code", () => {
    renderApp("/", createLocalRoomsApi());
    const field = screen.getByRole("textbox", { name: "Room code or link" });
    fireEvent.change(field, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/6-character room code/);
  });
});
