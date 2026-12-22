import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  KEEP_AWAKE_INTERVAL_MS,
  KEEP_AWAKE_UTC_HOURS,
  shouldPing,
  startKeepAwake,
} from "./keepAwake.js";

const URL = "https://beatroom.example.com";
const NOON = new Date("2026-12-22T12:00:00Z");
const NIGHT = new Date("2026-12-22T03:00:00Z");

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const fetchFn = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  fetchFn.mockResolvedValue({ ok: true, status: 200 });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("shouldPing", () => {
  it.each([
    ["05:59", false],
    ["06:00", true],
    ["22:59", true],
    ["23:00", false],
  ])("at %s UTC is %s", (time, expected) => {
    expect(shouldPing(new Date(`2026-12-22T${time}:00Z`))).toBe(expected);
  });

  it("stays well inside Render's 750 free hours in the longest month", () => {
    const hours = (KEEP_AWAKE_UTC_HOURS.to - KEEP_AWAKE_UTC_HOURS.from) * 31;
    expect(hours).toBeLessThan(600);
  });
});

describe("startKeepAwake", () => {
  it("pings its own health endpoint more often than every 15 minutes", async () => {
    const stop = startKeepAwake({ publicUrl: URL, logger, fetchFn, now: () => NOON });
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(`${URL}/api/health`, expect.anything());
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(fetchFn).toHaveBeenCalledTimes(3);

    stop();
    await vi.advanceTimersByTimeAsync(3 * KEEP_AWAKE_INTERVAL_MS);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("lets the server sleep at night", async () => {
    startKeepAwake({ publicUrl: URL, logger, fetchFn, now: () => NIGHT });
    await vi.advanceTimersByTimeAsync(3 * KEEP_AWAKE_INTERVAL_MS);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("does nothing without a public URL", async () => {
    startKeepAwake({ publicUrl: undefined, logger, fetchFn, now: () => NOON });
    await vi.advanceTimersByTimeAsync(3 * KEEP_AWAKE_INTERVAL_MS);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("logs a failed or refused ping and tries again", async () => {
    fetchFn.mockRejectedValueOnce(new Error("offline"));
    fetchFn.mockResolvedValueOnce({ ok: false, status: 503 });
    startKeepAwake({ publicUrl: URL, logger, fetchFn, now: () => NOON });
    await vi.advanceTimersByTimeAsync(3 * KEEP_AWAKE_INTERVAL_MS);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith("server", expect.any(String), { status: 503 });
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });
});
