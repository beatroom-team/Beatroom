import { describe, expect, it, vi } from "vitest";
import { createLocalCursorChannel } from "./cursorChannel";

function fakeBroadcast() {
  const listeners = new Set<(e: Event) => void>();
  const posted: unknown[] = [];
  const open = vi.fn(() => ({
    postMessage: (data: unknown) => posted.push(data),
    addEventListener: (_: string, fn: EventListenerOrEventListenerObject) =>
      listeners.add(fn as (e: Event) => void),
    removeEventListener: (_: string, fn: EventListenerOrEventListenerObject) =>
      listeners.delete(fn as (e: Event) => void),
    close: vi.fn(),
  }));
  const deliver = (data: unknown) =>
    listeners.forEach((fn) => fn(new MessageEvent("message", { data })));
  return { open, posted, deliver, listeners };
}

const move = { userId: "ana", nickname: "Ana", color: "#f00", x: 0.25, y: 0.5 };

describe("createLocalCursorChannel", () => {
  it("is null without BroadcastChannel support", () => {
    expect(createLocalCursorChannel("room:k7x2mq", null)).toBeNull();
  });

  it("scopes the channel to the room or side and posts moves", () => {
    const fake = fakeBroadcast();
    const channel = createLocalCursorChannel("room:k7x2mq:side:A", fake.open)!;
    expect(fake.open).toHaveBeenCalledWith("beatroom-cursors:room:k7x2mq:side:A");
    channel.send(move);
    expect(fake.posted).toEqual([move]);
  });

  it("delivers valid moves, ignores malformed ones and unsubscribes", () => {
    const fake = fakeBroadcast();
    const channel = createLocalCursorChannel("room:k7x2mq", fake.open)!;
    const seen = vi.fn();
    const off = channel.subscribe(seen);
    fake.deliver(move);
    fake.deliver({ userId: "ana", x: "far" });
    fake.deliver(null);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith(move);
    off();
    expect(fake.listeners.size).toBe(0);
  });

  it("accepts a keys area with a scale pitch and drops bad areas or pitches", () => {
    const fake = fakeBroadcast();
    const channel = createLocalCursorChannel("room:k7x2mq", fake.open)!;
    const seen = vi.fn();
    channel.subscribe(seen);
    fake.deliver({ ...move, area: "keys", pitch: 64 });
    fake.deliver({ ...move, area: "mixer" });
    fake.deliver({ ...move, area: "keys", pitch: 61 });
    fake.deliver({ ...move, pitch: "E4" });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(seen).toHaveBeenCalledWith({ ...move, area: "keys", pitch: 64 });
  });
});
