import { describe, expect, it } from "vitest";
import {
  AVATAR_SEED_MAX,
  AvatarChoiceSchema,
  UpdateProfileSchema,
  AccountSchema,
  CredentialsSchema,
  defaultAccountColor,
  DeleteAccountSchema,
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
      avatar: { kind: "initials" },
      bio: "",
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

describe("AvatarChoiceSchema (#176)", () => {
  it.each([
    { kind: "initials" },
    { kind: "preset", id: "vinyl" },
    { kind: "generated", seed: 0 },
    { kind: "generated", seed: AVATAR_SEED_MAX },
  ])("accepts %j", (choice) => {
    expect(AvatarChoiceSchema.safeParse(choice).success).toBe(true);
  });

  it.each([
    { kind: "photo", url: "https://example.com/a.png" },
    { kind: "preset", id: "tuba" },
    { kind: "generated", seed: -1 },
    { kind: "generated", seed: 1.5 },
    { kind: "generated", seed: AVATAR_SEED_MAX + 1 },
    {},
  ])("rejects %j", (choice) => {
    expect(AvatarChoiceSchema.safeParse(choice).success).toBe(false);
  });
});

describe("UpdateProfileSchema (#176)", () => {
  it("trims the display name and bio", () => {
    expect(UpdateProfileSchema.parse({ displayName: "  DJ Kit ", bio: " hi " })).toEqual({
      displayName: "DJ Kit",
      bio: "hi",
    });
  });

  it("allows an empty bio but not an empty display name", () => {
    expect(UpdateProfileSchema.safeParse({ bio: "   " }).success).toBe(true);
    expect(UpdateProfileSchema.safeParse({ displayName: "   " }).success).toBe(false);
  });

  it("keeps to the limits and the player colors", () => {
    expect(UpdateProfileSchema.safeParse({ displayName: "x".repeat(25) }).success).toBe(false);
    expect(UpdateProfileSchema.safeParse({ bio: "x".repeat(141) }).success).toBe(false);
    expect(UpdateProfileSchema.safeParse({ color: "#000000" }).success).toBe(false);
    expect(UpdateProfileSchema.safeParse({ color: "#7fb7a4" }).success).toBe(true);
  });

  it("rejects an empty patch and fields that can't be edited", () => {
    expect(UpdateProfileSchema.safeParse({}).success).toBe(false);
    expect(UpdateProfileSchema.safeParse({ username: "boss" }).success).toBe(false);
    expect(UpdateProfileSchema.safeParse({ bio: "hi", passwordHash: "x" }).success).toBe(false);
  });
});

describe("DeleteAccountSchema (#196)", () => {
  it("takes any non-empty password up to the maximum, even one too short to sign up", () => {
    expect(DeleteAccountSchema.parse({ password: "short" })).toEqual({ password: "short" });
    expect(DeleteAccountSchema.safeParse({ password: "x".repeat(128) }).success).toBe(true);
  });

  it.each([
    {},
    { password: "" },
    { password: "x".repeat(129) },
    { password: "pw", username: "kit" },
  ])("rejects %j", (body) => {
    expect(DeleteAccountSchema.safeParse(body).success).toBe(false);
  });
});
