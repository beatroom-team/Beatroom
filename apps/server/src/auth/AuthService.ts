import { randomUUID } from "node:crypto";
import {
  DEFAULT_AVATAR,
  defaultAccountColor,
  ERROR_CODES,
  type Account,
  type Credentials,
  type UpdateProfile,
} from "@beatroom/shared";
import mongoose from "mongoose";
import { SessionModel, type SessionDocument } from "../db/models/SessionModel.js";
import { UserModel, type UserDocument } from "../db/models/UserModel.js";
import { logger, type Logger } from "../logger.js";
import { hashPassword, verifyPassword } from "./password.js";
import { hashSessionToken, newSessionToken, SESSION_TTL_MS } from "./sessionToken.js";

export interface UserRepository {
  findByUsername(username: string): Promise<UserDocument | null>;
  findById(id: string): Promise<UserDocument | null>;
  /** Resolves false when the username is already taken. */
  insert(user: UserDocument): Promise<boolean>;
  /** Sets the given profile fields; the updated account, or null if it doesn't exist. */
  updateProfile(id: string, patch: UpdateProfile): Promise<UserDocument | null>;
  /** Deletes the account for real; false if it was already gone. */
  delete(id: string): Promise<boolean>;
}

export interface SessionRepository {
  insert(session: SessionDocument): Promise<void>;
  find(id: string): Promise<SessionDocument | null>;
  delete(id: string): Promise<void>;
  /** Deletes every session of the account: signs it out on every device. */
  deleteByUser(userId: string): Promise<void>;
}

function assertConnected(): void {
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
    throw new Error("MongoDB is not connected");
  }
}

const DUPLICATE_KEY = 11000;

export class MongooseUserRepository implements UserRepository {
  async findByUsername(username: string): Promise<UserDocument | null> {
    assertConnected();
    return UserModel.findOne({ username }).lean<UserDocument>().exec();
  }

  async findById(id: string): Promise<UserDocument | null> {
    assertConnected();
    return UserModel.findById(id).lean<UserDocument>().exec();
  }

  async insert(user: UserDocument): Promise<boolean> {
    assertConnected();
    try {
      await UserModel.create(user);
      return true;
    } catch (err) {
      if ((err as { code?: unknown }).code === DUPLICATE_KEY) return false;
      throw err;
    }
  }

  async updateProfile(id: string, patch: UpdateProfile): Promise<UserDocument | null> {
    assertConnected();
    return UserModel.findByIdAndUpdate(id, { $set: patch }, { new: true })
      .lean<UserDocument>()
      .exec();
  }

  async delete(id: string): Promise<boolean> {
    assertConnected();
    const result = await UserModel.deleteOne({ _id: id }).exec();
    return result.deletedCount > 0;
  }
}

export class MongooseSessionRepository implements SessionRepository {
  async insert(session: SessionDocument): Promise<void> {
    assertConnected();
    await SessionModel.create(session);
  }

  async find(id: string): Promise<SessionDocument | null> {
    assertConnected();
    return SessionModel.findById(id).lean<SessionDocument>().exec();
  }

  async delete(id: string): Promise<void> {
    assertConnected();
    await SessionModel.deleteOne({ _id: id }).exec();
  }

  async deleteByUser(userId: string): Promise<void> {
    assertConnected();
    await SessionModel.deleteMany({ userId }).exec();
  }
}

export type AuthResult =
  | { ok: true; token: string; account: Account }
  | {
      ok: false;
      code: typeof ERROR_CODES.USERNAME_TAKEN | typeof ERROR_CODES.INVALID_CREDENTIALS;
    };

export type DeleteAccountResult =
  | { ok: true }
  | {
      ok: false;
      code: typeof ERROR_CODES.UNAUTHORIZED | typeof ERROR_CODES.INVALID_CREDENTIALS;
    };

export type AuthServiceOptions = {
  now?: () => number;
  newId?: () => string;
  newToken?: () => string;
  hash?: (password: string) => Promise<string>;
  log?: Logger;
};

/** The public shape of an account (plan §9.4): never the hash. */
export function toAccount(user: UserDocument): Account {
  return {
    id: user._id,
    username: user.username,
    displayName: user.displayName,
    color: user.color,
    createdAt: new Date(user.createdAt).getTime(),
    avatar: user.avatar ?? DEFAULT_AVATAR,
    bio: user.bio ?? "",
  };
}

/**
 * Sign-up, sign-in, sign-out, account deletion and session lookup (plan §2.7). Credentials arrive already
 * parsed by `CredentialsSchema`, so usernames are lowercase.
 */
export class AuthService {
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly newToken: () => string;
  private readonly hash: (password: string) => Promise<string>;
  private readonly log: Logger;
  /** Compared against when the username is unknown, so both failures take as long. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    options: AuthServiceOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
    this.newToken = options.newToken ?? newSessionToken;
    this.hash = options.hash ?? ((password) => hashPassword(password));
    this.log = options.log ?? logger;
  }

  async signup({ username, password }: Credentials): Promise<AuthResult> {
    if (await this.users.findByUsername(username)) {
      return { ok: false, code: ERROR_CODES.USERNAME_TAKEN };
    }
    const user: UserDocument = {
      _id: this.newId(),
      username,
      displayName: username,
      color: defaultAccountColor(username),
      passwordHash: await this.hash(password),
      createdAt: new Date(this.now()),
    };
    // A parallel sign-up can take the name between the check and the insert.
    if (!(await this.users.insert(user))) {
      return { ok: false, code: ERROR_CODES.USERNAME_TAKEN };
    }
    return this.startSession(user);
  }

  async login({ username, password }: Credentials): Promise<AuthResult> {
    const user = await this.users.findByUsername(username);
    if (!user) {
      this.dummyHash ??= this.hash("not a real password");
      await verifyPassword(password, await this.dummyHash);
      return { ok: false, code: ERROR_CODES.INVALID_CREDENTIALS };
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      return { ok: false, code: ERROR_CODES.INVALID_CREDENTIALS };
    }
    return this.startSession(user);
  }

  /** Edits the account's profile (plan §2.8). Null if the account is gone. */
  async updateProfile(accountId: string, patch: UpdateProfile): Promise<Account | null> {
    const user = await this.users.updateProfile(accountId, patch);
    return user ? toAccount(user) : null;
  }

  /**
   * Deletes the account after checking its password again (plan §2.7): the user document,
   * with its ratings, then all its sessions. Matches and records keep their nicknames and
   * `accountIds`, which no longer resolve to anyone.
   */
  async deleteAccount(accountId: string, password: string): Promise<DeleteAccountResult> {
    const user = await this.users.findById(accountId);
    if (!user) return { ok: false, code: ERROR_CODES.UNAUTHORIZED };
    if (!(await verifyPassword(password, user.passwordHash))) {
      return { ok: false, code: ERROR_CODES.INVALID_CREDENTIALS };
    }
    // The user first: if this throws, nothing has changed. False means a parallel request
    // already deleted it, which is the same outcome.
    await this.users.delete(accountId);
    try {
      await this.sessions.deleteByUser(accountId);
    } catch (err) {
      // The account is gone either way: resolve() returns null for these sessions and the
      // TTL index removes them.
      this.log.error("auth", "Deleted an account but not its sessions", err);
    }
    return { ok: true };
  }

  async logout(token: string): Promise<void> {
    await this.sessions.delete(hashSessionToken(token));
  }

  /** The account behind a session token, or null if it is unknown or expired. */
  async resolve(token: string): Promise<Account | null> {
    const id = hashSessionToken(token);
    const session = await this.sessions.find(id);
    if (!session) return null;
    if (new Date(session.expiresAt).getTime() <= this.now()) {
      await this.sessions.delete(id);
      return null;
    }
    const user = await this.users.findById(session.userId);
    return user ? toAccount(user) : null;
  }

  private async startSession(user: UserDocument): Promise<AuthResult> {
    const token = this.newToken();
    const now = this.now();
    await this.sessions.insert({
      _id: hashSessionToken(token),
      userId: user._id,
      createdAt: new Date(now),
      expiresAt: new Date(now + SESSION_TTL_MS),
    });
    return { ok: true, token, account: toAccount(user) };
  }
}
