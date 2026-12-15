import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RoomsApiError, createLocalRoomsApi, type RoomsApi } from "../net/roomsApi";
import { renderApp } from "../test/renderApp";

describe("Landing", () => {
  it("creates a room with the picked mode and opens it", async () => {
    const api = createLocalRoomsApi(() => 0);
    const createRoom = vi.spyOn(api, "createRoom");
    const router = renderApp("/", api);

    fireEvent.click(screen.getByRole("radio", { name: /Face-Off/ }));
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/room/aaaaaa"));
    expect(createRoom).toHaveBeenCalledWith("duel");
  });

  it("defaults to Open Floor (jam) and lists all four modes", () => {
    renderApp("/", createLocalRoomsApi());
    const modes = screen.getAllByRole("radio");
    expect(modes).toHaveLength(4);
    expect(screen.getByRole("radio", { name: /Open Floor/ })).toBeChecked();
  });

  it("shows an error toast when the room can't be created", async () => {
    const api: RoomsApi = {
      createRoom: () => Promise.reject(new RoomsApiError("Can't reach the Beatroom server.")),
      getRoom: () => Promise.resolve(null),
    };
    renderApp("/", api);
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findByText("Can't reach the Beatroom server.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create room" })).toBeEnabled();
  });

  it("joins by code or pasted link", async () => {
    const router = renderApp("/", createLocalRoomsApi());
    const field = screen.getByRole("textbox", { name: "Room code or link" });

    fireEvent.change(field, { target: { value: "https://beatroom.app/room/K7X2MQ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/room/k7x2mq"));
  });

  it("explains an invalid code", () => {
    renderApp("/", createLocalRoomsApi());
    const field = screen.getByRole("textbox", { name: "Room code or link" });
    fireEvent.change(field, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription(/6-character room code/);
  });
});
