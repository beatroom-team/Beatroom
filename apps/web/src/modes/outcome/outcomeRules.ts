import type { AvatarChoice, Note } from "@beatroom/shared";

/** Pure helpers for the outcome screen (#139, plan §2.5). No React here. */

/** The parts of a finished beat the outcome screen shows and exports. */
export interface OutcomeRecord {
  name: string;
  bpm: number;
  tracks: readonly { id: string; pattern: readonly (string | null)[] }[];
  notes: readonly Note[];
}

export interface Person {
  id: string;
  nickname: string;
  color: string;
  /** A signed-in player's profile picture (plan §2.8). */
  avatar?: AvatarChoice;
}

export interface Contributor extends Person {
  steps: number;
  notes: number;
}

const LEFT = "Someone who left";
const LEFT_COLOR = "var(--color-ink-subtle)";

/**
 * Who played on the record: everyone who placed a step or a note, with how many of each,
 * most first (ties by name, so every screen agrees). People who left keep their share.
 */
export function contributors(
  tracks: OutcomeRecord["tracks"],
  notes: readonly Note[],
  people: readonly Person[],
): Contributor[] {
  const byId = new Map<string, Contributor>();
  const entry = (id: string) => {
    let c = byId.get(id);
    if (!c) {
      const p = people.find((person) => person.id === id);
      c = { id, nickname: p?.nickname ?? LEFT, color: p?.color ?? LEFT_COLOR, steps: 0, notes: 0 };
      if (p?.avatar) c.avatar = p.avatar;
      byId.set(id, c);
    }
    return c;
  };
  for (const track of tracks) {
    for (const author of track.pattern) if (author !== null) entry(author).steps += 1;
  }
  for (const note of notes) entry(note.by).notes += 1;
  return [...byId.values()].sort(
    (a, b) => b.steps + b.notes - (a.steps + a.notes) || a.nickname.localeCompare(b.nickname),
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Wild Card Session · 15 Dec 2026": the name until players can choose one (#140). */
export function defaultRecordName(modeName: string, date: Date): string {
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
  return `${modeName} Session · ${day}`;
}

/** "beatroom-wild-card-session-15-dec-2026.json", or `.wav` for the audio export (#60). */
export function recordFileName(name: string, ext: "json" | "wav" = "json"): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `beatroom-${slug || "record"}.${ext}`;
}

/**
 * The record as a small JSON file. Steps keep only on/off and notes only step and pitch,
 * so nicknames and user ids stay out of a file people may pass around.
 */
export function recordToJson(record: OutcomeRecord): string {
  return JSON.stringify(
    {
      format: "beatroom-record",
      version: 1,
      name: record.name,
      bpm: record.bpm,
      tracks: record.tracks.map((t) => ({
        id: t.id,
        steps: t.pattern.map((author) => (author === null ? 0 : 1)),
      })),
      notes: record.notes.map(({ step, pitch }) => ({ step, pitch })),
    },
    null,
    2,
  );
}
