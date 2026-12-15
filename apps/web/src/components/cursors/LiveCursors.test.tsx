import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CursorChannel, CursorMessage } from "./cursorChannel";
import { LiveCursors } from "./LiveCursors";

function fakeChannel() {
  const listeners = new Set<(m: CursorMessage) => void>();
  const sent: CursorMessage[] = [];
  const channel: CursorChannel = {
    send: (m) => sent.push(m),
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    close: () => {},
  };
  const receive = (m: CursorMessage) =>
    act(() => {
      listeners.forEach((fn) => fn(m));
    });
  return { channel, sent, receive };
}

const me = { id: "me", nickname: "Arda", color: "#fff" };
const ana = { userId: "ana", nickname: "Ana", color: "#ff5d73", x: 0.5, y: 0.25 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function renderCursors(readOnly = false) {
  const fake = fakeChannel();
  const { container } = render(
    <LiveCursors channel={fake.channel} me={me} readOnly={readOnly} now={Date.now}>
      <div>grid</div>
    </LiveCursors>,
  );
  const box = container.firstElementChild as HTMLElement;
  box.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200 }) as DOMRect;
  const move = (x: number, y: number) =>
    act(() => {
      box.dispatchEvent(new MouseEvent("pointermove", { clientX: x, clientY: y, bubbles: true }));
    });
  return { ...fake, move };
}

describe("LiveCursors", () => {
  it("shows other people's cursors with their name and color at the shared position", () => {
    const { receive } = renderCursors();
    receive(ana);
    const cursor = screen.getByTestId("cursor-ana");
    expect(cursor).toHaveTextContent("Ana");
    expect(cursor).toHaveStyle({ left: "50%", top: "25%" });
    expect(cursor.parentElement).toHaveAttribute("aria-hidden", "true");
  });

  it("ignores its own echo and drops cursors that go quiet", () => {
    const { receive } = renderCursors();
    receive({ ...ana, userId: "me" });
    expect(screen.queryByTestId("cursor-me")).not.toBeInTheDocument();
    receive(ana);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByTestId("cursor-ana")).not.toBeInTheDocument();
  });

  it("sends throttled, normalized pointer positions", () => {
    const { sent, move } = renderCursors();
    move(100, 50);
    move(200, 100);
    move(300, 150);
    expect(sent).toEqual([{ userId: "me", nickname: "Arda", color: "#fff", x: 0.25, y: 0.25 }]);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(sent.at(-1)).toMatchObject({ x: 0.75, y: 0.75 });
    expect(sent).toHaveLength(2);
  });

  it("sends nothing for spectators", () => {
    const { sent, move } = renderCursors(true);
    move(100, 50);
    expect(sent).toHaveLength(0);
  });

  it("shows a cursor only over its own area, with the pitch over the keys", () => {
    const fake = fakeChannel();
    const pitchAt = vi.fn(() => 64);
    const { container } = render(
      <>
        <LiveCursors channel={fake.channel} me={me} now={Date.now}>
          <div>grid</div>
        </LiveCursors>
        <LiveCursors channel={fake.channel} me={me} now={Date.now} area="keys" pitchAt={pitchAt}>
          <div>keys</div>
        </LiveCursors>
      </>,
    );
    fake.receive({ ...ana, area: "keys", pitch: 64 });
    const cursors = screen.getAllByTestId("cursor-ana");
    expect(cursors).toHaveLength(1);
    expect(cursors[0]).toHaveTextContent("Ana · E4");
    expect(cursors[0]!.closest("div.relative")).toHaveTextContent("keys");

    // Back over the drum grid: the keys box drops it, the grid box shows it.
    fake.receive(ana);
    expect(screen.getAllByTestId("cursor-ana")).toHaveLength(1);
    expect(screen.getByTestId("cursor-ana")).toHaveTextContent(/^Ana$/);

    const keysBox = container.children[1] as HTMLElement;
    keysBox.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    act(() => {
      keysBox.dispatchEvent(
        new MouseEvent("pointermove", { clientX: 10, clientY: 20, bubbles: true }),
      );
    });
    expect(fake.sent).toEqual([
      { userId: "me", nickname: "Arda", color: "#fff", area: "keys", x: 0.1, y: 0.2, pitch: 64 },
    ]);
  });
});
