import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AuthProvider } from "../../store/AuthContext";
import { createAuthStore, createLocalAuthApi } from "../../store/authStore";
import { memoryStorage } from "../../test/memoryStorage";
import { AccountButton } from "./AccountButton";

function setup() {
  const api = createLocalAuthApi();
  const store = createAuthStore(api, memoryStorage());
  render(
    <MemoryRouter>
      <AuthProvider store={store}>
        <AccountButton />
      </AuthProvider>
    </MemoryRouter>,
  );
  return { api, store };
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("AccountButton and AuthDialog (#174)", () => {
  it("creates an account and shows the signed-in name", async () => {
    const { store } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    fill("Username", "Kit");
    fill("Password", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByText("kit")).toBeInTheDocument();
    expect(store.getState().status).toBe("signed-in");

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(store.getState().status).toBe("guest"));
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("shows the sign-up rules before sending anything", () => {
    const { api } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    fill("Username", "a b");
    fill("Password", "short");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByLabelText("Username")).toHaveAccessibleDescription(/Use only letters/);
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(/at least 8/);
    expect(api.accounts.size).toBe(0);
  });

  it("explains a wrong password", async () => {
    const { api } = setup();
    api.accounts.set("kit", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fill("Username", "kit");
    fill("Password", "wrong horse");
    fireEvent.click(screen.getAllByRole("button", { name: "Sign in" }).at(-1)!);

    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong username or password.");
  });

  it("explains a taken username", async () => {
    const { api } = setup();
    api.accounts.set("kit", "correct horse");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    fireEvent.click(screen.getByRole("tab", { name: "Create account" }));
    fill("Username", "kit");
    fill("Password", "another password");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/taken/);
  });
});

describe("AccountButton profile link (#176)", () => {
  it("links the signed-in name to the profile page", async () => {
    const { store } = setup();
    await store.getState().signUp({ username: "kit", password: "correct horse" });
    expect(await screen.findByRole("link", { name: /kit/ })).toHaveAttribute("href", "/u/kit");
  });
});
