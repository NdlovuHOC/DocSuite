import fs from "node:fs";
import { PATHS } from "./paths";

/**
 * Structured logger — writes one JSON object per line to both stdout and a
 * local log file. Local file logging stands in for CloudWatch Logs, which the
 * AWS deployment will use later; keeping the call sites uniform means only
 * this module changes.
 *
 * Secrets must never be passed in `meta` — callers redact tokens before
 * logging (see lib/store maskToken and the GitHub client).
 */
type Level = "info" | "warn" | "error";

export interface LogEntry {
  ts: string;
  level: Level;
  event: string;
  [key: string]: unknown;
}

function write(level: Level, event: string, meta: Record<string, unknown> = {}) {
  const entry: LogEntry = { ts: new Date().toISOString(), level, event, ...meta };
  const line = JSON.stringify(entry);

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  try {
    fs.mkdirSync(PATHS.root, { recursive: true });
    fs.appendFileSync(PATHS.logFile, line + "\n");
  } catch {
    // Never let a logging failure break a request.
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => write("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => write("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => write("error", event, meta),
};

/** Read the most recent log entries (newest first) for the in-app activity view. */
export function readRecentLogs(limit = 100): LogEntry[] {
  try {
    const raw = fs.readFileSync(PATHS.logFile, "utf-8");
    const lines = raw.split("\n").filter(Boolean);
    return lines
      .slice(-limit)
      .reverse()
      .map((l) => {
        try {
          return JSON.parse(l) as LogEntry;
        } catch {
          return { ts: "", level: "info", event: "unparseable", raw: l } as LogEntry;
        }
      });
  } catch {
    return [];
  }
}
