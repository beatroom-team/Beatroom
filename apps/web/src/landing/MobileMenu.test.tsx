import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createLocalRoomsApi } from "../net/roomsApi";
import { renderApp } from "../test/renderApp";

// jsdom applies no Tailwind, so the desktop links are in the DOM too: link queries are
// scoped to the menu's panel.
function setup() {
  const router = renderApp("/", createLocalRoomsApi());
  const button = screen.getByRole("button", { name: "Menu" });
  const panelId = button.getAttribute("aria-controls") ?? "";
  const panel = document.getElementById(panelId);
  if (!panel) throw new Error("menu panel missing");
  return { router, button, panel };
}

describe("Landing mobile menu", () => {
  it("is closed at first, opens with the four links in order and closes again", () => {
    const { button, panel } = setup();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toBeVisible();

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(panel).toBeVisible();
    expect(
      within(panel)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Modes", "How it works", "Join a room", "Leaderboard"]);

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(panel).not.toBeVisible();
  });

  it("closes on Escape and puts focus back on the button", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    within(panel).getByRole("link", { name: "Modes" }).focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel).not.toBeVisible();
    expect(button).toHaveFocus();
  });

  it("stays open for a pointerdown inside and closes for one outside", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    fireEvent.pointerDown(within(panel).getByRole("link", { name: "Modes" }));
    fireEvent.pointerDown(button);
    expect(panel).toBeVisible();

    fireEvent.pointerDown(screen.getByRole("main"));
    expect(panel).not.toBeVisible();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("closes when a link is chosen", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    fireEvent.click(within(panel).getByRole("link", { name: "Modes" }));
    expect(panel).not.toBeVisible();
  });

  it("goes to the leaderboard", async () => {
    const { router, button, panel } = setup();
    fireEvent.click(button);
    fireEvent.click(within(panel).getByRole("link", { name: "Leaderboard" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/leaderboard"));
  });

  it("points Join a room at the join panel, which exists", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    expect(within(panel).getByRole("link", { name: "Join a room" })).toHaveAttribute(
      "href",
      "#join",
    );
    const target = document.getElementById("join");
    expect(target).not.toBeNull();
    expect(target).toHaveAccessibleName("Join a room");
  });
});
