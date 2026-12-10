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

  it("renders the Room page with the code at /room/:code", () => {
    renderAt("/room/k7x2mq");
    expect(screen.getByRole("heading", { name: "Room" })).toBeInTheDocument();
    expect(screen.getByText("k7x2mq")).toBeInTheDocument();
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
