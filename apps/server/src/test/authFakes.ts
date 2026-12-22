import type { UpdateProfile } from "@beatroom/shared";
import { AuthService, type SessionRepository, type UserRepository } from "../auth/AuthService.js";
import { hashPassword } from "../auth/password.js";
import type { SessionDocument } from "../db/models/SessionModel.js";
import type { UserDocument } from "../db/models/UserModel.js";
import type { Logger } from "../logger.js";

/** In-memory repositories for auth tests (guide §9: never a real database). */
export class MemoryUserRepository implements UserRepository {
  readonly byId = new Map<string, UserDocument>();

  findByUsername(username: string): Promise<UserDocument | null> {
    return Promise.resolve([...this.byId.values()].find((u) => u.username === username) ?? null);
  }

  findById(id: string): Promise<UserDocument | null> {
    return Promise.resolve(this.byId.get(id) ?? null);
  }

  insert(user: UserDocument): Promise<boolean> {
    if ([...this.byId.values()].some((u) => u.username === user.username)) {
      return Promise.resolve(false);
    }
    this.byId.set(user._id, user);
    return Promise.resolve(true);
  }

  updateProfile(id: string, patch: UpdateProfile): Promise<UserDocument | null> {
    const user = this.byId.get(id);
    if (!user) return Promise.resolve(null);
    const updated = { ...user, ...patch };
    this.byId.set(id, updated);
    return Promise.resolve(updated);
  }

  delete(id: string): Promise<boolean> {
    return Promise.resolve(this.byId.delete(id));
  }
}

export class MemorySessionRepository implements SessionRepository {
  readonly byId = new Map<string, SessionDocument>();

  insert(session: SessionDocument): Promise<void> {
    this.byId.set(session._id, session);
    return Promise.resolve();
  }

  find(id: string): Promise<SessionDocument | null> {
    return Promise.resolve(this.byId.get(id) ?? null);
  }

  delete(id: string): Promise<void> {
    this.byId.delete(id);
    return Promise.resolve();
  }

  deleteByUser(userId: string): Promise<void> {
    for (const [id, session] of this.byId) if (session.userId === userId) this.byId.delete(id);
    return Promise.resolve();
  }
}

/** Cheap scrypt cost so tests stay fast. */
export const fastHash = (password: string) => hashPassword(password, { N: 1024, r: 8, p: 1 });

export function createTestAuth(options: { now?: () => number; log?: Logger } = {}) {
  const users = new MemoryUserRepository();
  const sessions = new MemorySessionRepository();
  let seq = 0;
  const auth = new AuthService(users, sessions, {
    now: options.now,
    log: options.log,
    hash: fastHash,
    newId: () => `acc_${++seq}`,
    newToken: () => `token_${seq}_${Math.random().toString(36).slice(2)}`,
  });
  return { auth, users, sessions };
}
