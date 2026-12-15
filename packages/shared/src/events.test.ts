import { describe, expect, it } from "vitest";
import { EVENTS } from "./events.js";

describe("EVENTS", () => {
  it("defines all 34 socket event names from plan §10.2–§10.4", () => {
    const values = Object.values(EVENTS);
    expect(values).toHaveLength(34);
    expect(new Set(values).size).toBe(values.length);
  });

  it("uses kebab-case for every event name", () => {
    for (const name of Object.values(EVENTS)) {
      expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });
});
