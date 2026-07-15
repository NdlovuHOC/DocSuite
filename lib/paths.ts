import path from "node:path";

/**
 * Local on-disk locations for app state.
 *
 * These are a stand-in for the eventual AWS backends: `config.json` → SSM
 * Parameter Store / Secrets Manager, `documentation.md` → S3, `doc-suite.log`
 * → CloudWatch Logs. Everything the app persists is funnelled through the
 * `lib/store` and `lib/logger` modules so those swaps are localized.
 */
const ROOT = path.join(process.cwd(), ".doc-suite");

export const PATHS = {
  root: ROOT,
  config: path.join(ROOT, "config.json"),
  documentation: path.join(ROOT, "documentation.md"),
  logFile: path.join(ROOT, "doc-suite.log"),
  // Committed seed used until the user edits the documentation in-app.
  seedDocumentation: path.join(process.cwd(), "docs", "documentation.md"),
};
