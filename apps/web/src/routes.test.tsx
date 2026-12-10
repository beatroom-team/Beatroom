import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "./routes";

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe("routes", () => {
  it("renders the Landing page at /", () => {
    renderAt("/");
    expect(screen.getByRole("heading", { name: "Beatroom" })).toBeInTheDocument();
  });

  it("renders the Enter studio gate for the room at /room/:code", () => {
    renderAt("/room/k7x2mq");
    expect(screen.getByRole("heading", { name: "Room k7x2mq" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enter studio" })).toBeInTheDocument();
  });

  it("lazy-loads the component gallery at /dev/components", async () => {
    renderAt("/dev/components");
    expect(await screen.findByRole("heading", { name: "Components" })).toBeInTheDocument();
  });

  it("renders Not found for unknown paths", () => {
    renderAt("/nope");
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});
