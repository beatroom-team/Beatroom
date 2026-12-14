export type LogLevel = "info" | "warn" | "error";

export type LogSink = {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
};

export interface Logger {
  info(roomOrScope: string, message: string, meta?: Record<string, unknown>): void;
  warn(roomOrScope: string, message: string, meta?: Record<string, unknown>): void;
  error(roomOrScope: string, message: string, err?: unknown): void;
}

const defaultSink: LogSink = {
  stdout: (line) => {
    process.stdout.write(`${line}\n`);
  },
  stderr: (line) => {
    process.stderr.write(`${line}\n`);
  },
};

function formatLine(
  level: LogLevel,
  roomOrScope: string,
  message: string,
  now: () => Date,
  extra?: Record<string, unknown>,
): string {
  const entry: Record<string, unknown> = {
    ts: now().toISOString(),
    level,
    room: roomOrScope,
    msg: message,
    ...extra,
  };
  return JSON.stringify(entry);
}

/** Creates a small structured server logger with room/scope in every line (guide §3). */
export function createLogger(
  sink: LogSink = defaultSink,
  now: () => Date = () => new Date(),
): Logger {
  return {
    info(roomOrScope, message, meta) {
      sink.stdout(formatLine("info", roomOrScope, message, now, meta));
    },
    warn(roomOrScope, message, meta) {
      sink.stderr(formatLine("warn", roomOrScope, message, now, meta));
    },
    error(roomOrScope, message, err) {
      const errorMeta =
        err instanceof Error
          ? { error: err.message }
          : err !== undefined
            ? { error: typeof err === "string" ? err : JSON.stringify(err) }
            : undefined;
      sink.stderr(formatLine("error", roomOrScope, message, now, errorMeta));
    },
  };
}

export const logger = createLogger();
