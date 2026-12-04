import { describe, expect, it } from "vitest";
import { STEPS } from "./constants.js";

describe("constants", () => {
  it("uses a 16-step grid", () => {
    expect(STEPS).toBe(16);
  });
});
