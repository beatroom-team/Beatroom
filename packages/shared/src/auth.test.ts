import { describe, expect, it } from "vitest";
import {
  AccountSchema,
  CredentialsSchema,
  defaultAccountColor,
  HandshakeAuthSchema,
  PLAYER_COLORS,
  UsernameSchema,
} from "./auth.js";

describe("UsernameSchema", () => {
  it("trims and lowercases usernames", () => {
    expect(UsernameSchema.parse("  DJ_Kit99 ")).toBe("dj_kit99");
  });

  it.each(["ab", "a".repeat(21), "dj kit", "dj-kit", "dj.kit", "émile", ""])(
    "rejects %j",
    (name) => {
      expect(UsernameSchema.safeParse(name).success).toBe(false);
    },
  );

  it("accepts the length bounds", () => {
    expect(UsernameSchema.safeParse("abc").success).toBe(true);
    expect(UsernameSchema.safeParse("a".repeat(20)).success).toBe(true);
  });
});

describe("CredentialsSchema", () => {
  it("accepts 8 to 128 character passwords and keeps spaces", () => {
    expect(CredentialsSchema.parse({ username: "kit", password: " 1234567" }).password).toBe(
      " 1234567",
    );
    expect(
      CredentialsSchema.safeParse({ username: "kit", password: "x".repeat(128) }).success,
    ).toBe(true);
  });

  it("rejects short, long or missing passwords", () => {
    expect(CredentialsSchema.safeParse({ username: "kit", password: "1234567" }).success).toBe(
      false,
    );
    expect(
      CredentialsSchema.safeParse({ username: "kit", password: "x".repeat(129) }).success,
    ).toBe(false);
    expect(CredentialsSchema.safeParse({ username: "kit" }).success).toBe(false);
  });
});

describe("AccountSchema", () => {
  it("strips fields that are not public", () => {
    const parsed = AccountSchema.parse({
      id: "u1",
      username: "kit",
      displayName: "kit",
      color: "#e0805f",
      createdAt: 1,
      passwordHash: "secret",
    });
    expect(parsed).not.toHaveProperty("passwordHash");
  });
});

describe("HandshakeAuthSchema", () => {
  it("needs a non-empty token", () => {
    expect(HandshakeAuthSchema.safeParse({ token: "abc" }).success).toBe(true);
    expect(HandshakeAuthSchema.safeParse({ token: "" }).success).toBe(false);
    expect(HandshakeAuthSchema.safeParse({}).success).toBe(false);
  });
});

describe("defaultAccountColor", () => {
  it("is a player color and stable per username", () => {
    expect(PLAYER_COLORS).toContain(defaultAccountColor("kit"));
    expect(defaultAccountColor("kit")).toBe(defaultAccountColor("kit"));
  });
});
