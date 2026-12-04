import { describe, expect, it } from "vitest";
import { serverInfo } from "./index.js";

describe("server entry", () => {
  it("resolves @beatroom/shared from source", () => {
    expect(serverInfo.steps).toBe(16);
  });
});
