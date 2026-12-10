import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar, initials } from "./Avatar";

describe("initials", () => {
  it("takes the first letter of the first two words", () => {
    expect(initials("dj kat")).toBe("DK");
    expect(initials("  big   beat  boss ")).toBe("BB");
  });

  it("takes two letters of a single word", () => {
    expect(initials("arda")).toBe("AR");
    expect(initials("x")).toBe("X");
  });

  it("falls back to ? for empty names", () => {
    expect(initials("   ")).toBe("?");
  });
});

describe("Avatar", () => {
  it("is named by nickname and status", () => {
    render(<Avatar nickname="Arda" color="#ff5d73" status="offline" />);
    expect(screen.getByRole("img", { name: "Arda (offline)" })).toBeInTheDocument();
  });

  it("accepts a custom accessible name", () => {
    render(<Avatar nickname="Arda" color="#ff5d73" label="Arda (you)" />);
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
  });
});
