import { describe, expect, it } from "vitest";
import { EVENTS } from "./events.js";

describe("EVENTS", () => {
  it("defines all 36 socket event names from plan §10.2–§10.4", () => {
    const values = Object.values(EVENTS);
    expect(values).toHaveLength(36);
    expect(EVENTS.FINISH_WORK).toBe("finish-work");
    expect(EVENTS.WORK_FINISHED).toBe("work-finished");
    expect(new Set(values).size).toBe(values.length);
  });

  it("uses kebab-case for every event name", () => {
    for (const name of Object.values(EVENTS)) {
      expect(name).toMatch(/^[a-z]+(-[a-z]+)*$/);
    }
  });
});
