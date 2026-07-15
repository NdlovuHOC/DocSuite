import type { ChangedFile, IssueComment, PullRequestMeta } from "./github";

/**
 * Documentation-gap analysis.
 *
 * This is the seam for the AI agent. Today it runs a deterministic heuristic
 * so the tool is usable end-to-end; the planned Bedrock AgentCore agent will
 * implement the same `AnalyzeInput -> DocGapReport` contract, reasoning over
 * the diff + existing docs to produce the suggestions. Because every caller
 * goes through `analyzeDocGaps`, swapping the implementation is a one-file
 * change.
 */
export interface AnalyzeInput {
  pr: PullRequestMeta;
  files: ChangedFile[];
  comments: IssueComment[];
  documentation: string;
}

export interface DocSuggestion {
  /** "add" a new section/file, or "edit" an existing one. */
  action: "add" | "edit";
  /** Where the change should land (a doc heading or file path). */
  target: string;
  /** One-line description of the suggested change. */
  title: string;
  /** Why this change is warranted, tied to the PR. */
  rationale: string;
}

export interface DocGapReport {
  /** Analysis backend that produced this report. */
  engine: "heuristic" | "bedrock-agentcore";
  /** One-paragraph summary shown to the user and used as the comment preamble. */
  summary: string;
  suggestions: DocSuggestion[];
}

const DOC_FILE_RE = /\.(md|mdx|rst|txt)$/i;
const CODE_FILE_RE = /\.(ts|tsx|js|jsx|py|go|rb|java|rs|php|cs)$/i;

function docMentions(documentation: string, term: string): boolean {
  if (!term) return false;
  return documentation.toLowerCase().includes(term.toLowerCase());
}

/** Turn a changed source path into a documentation-facing concept name. */
function conceptName(filename: string): string {
  const base = filename.split("/").pop() ?? filename;
  return base.replace(CODE_FILE_RE, "").replace(/[-_]/g, " ").trim() || base;
}

export function analyzeDocGaps(input: AnalyzeInput): DocGapReport {
  const { pr, files, documentation } = input;
  const suggestions: DocSuggestion[] = [];

  const docFilesTouched = files.filter((f) => DOC_FILE_RE.test(f.filename));
  const codeFilesTouched = files.filter((f) => CODE_FILE_RE.test(f.filename));
  const newCodeFiles = codeFilesTouched.filter((f) => f.status === "added");

  // 1. New source files that the documentation has never heard of.
  for (const f of newCodeFiles) {
    const concept = conceptName(f.filename);
    if (!docMentions(documentation, concept)) {
      suggestions.push({
        action: "add",
        target: "Documentation — new section",
        title: `Document the new "${concept}" introduced by \`${f.filename}\``,
        rationale: `This PR adds \`${f.filename}\`, which is not referenced anywhere in the current documentation. New surfaces should be described so the docs stay complete.`,
      });
    }
  }

  // 2. Code changed but no docs changed alongside — likely drift.
  if (codeFilesTouched.length > 0 && docFilesTouched.length === 0) {
    const sample = codeFilesTouched
      .slice(0, 3)
      .map((f) => `\`${f.filename}\``)
      .join(", ");
    suggestions.push({
      action: "edit",
      target: "Documentation — affected sections",
      title: "Update the docs to reflect this PR's behavioral changes",
      rationale: `${codeFilesTouched.length} source file${codeFilesTouched.length === 1 ? "" : "s"} changed (${sample}) with no documentation edits in the same PR. Confirm whether any documented behavior, config, or interface shifted and update the corresponding section.`,
    });
  }

  // 3. Config / dependency surfaces that usually need a doc note.
  const configFile = files.find((f) =>
    /(^|\/)(package\.json|pyproject\.toml|requirements\.txt|\.env\.example|Dockerfile|.*\.ya?ml)$/i.test(
      f.filename,
    ),
  );
  if (configFile) {
    suggestions.push({
      action: "edit",
      target: "Documentation — Setup / Configuration",
      title: `Reflect the change to \`${configFile.filename}\` in setup/config docs`,
      rationale: `Configuration or dependency file \`${configFile.filename}\` changed. If it alters install steps, required env vars, or runtime config, the setup/configuration docs should be updated to match.`,
    });
  }

  // Always return the top 3 — the product promise is "3 appropriate
  // additions/edits". Pad with a review prompt if the diff was doc-neutral.
  while (suggestions.length < 3) {
    suggestions.push({
      action: "edit",
      target: "Documentation — review",
      title: "Confirm the documentation still matches after this change",
      rationale:
        "No obvious documentation gap was detected for this file set, but a quick manual pass confirms nothing documented has silently drifted.",
    });
  }

  const trimmed = suggestions.slice(0, 3);
  const summary =
    `Your changes to ${pr.headRef ? `\`${pr.headRef}\`` : "this branch"} touch ${files.length} file${files.length === 1 ? "" : "s"}` +
    `${newCodeFiles.length ? `, including ${newCodeFiles.length} new source file${newCodeFiles.length === 1 ? "" : "s"}` : ""}. ` +
    `Here ${trimmed.length === 1 ? "is" : "are"} ${trimmed.length} appropriate addition${trimmed.length === 1 ? "" : "s"}/edit${trimmed.length === 1 ? "" : "s"} to keep the documentation current.`;

  return { engine: "heuristic", summary, suggestions: trimmed };
}

/** Render a report as the Markdown body of a PR comment addressed to the author. */
export function renderComment(pr: PullRequestMeta, report: DocGapReport): string {
  const lines: string[] = [];
  lines.push(`@${pr.authorLogin} ${report.summary}`);
  lines.push("");
  report.suggestions.forEach((s, i) => {
    lines.push(`**${i + 1}. ${s.action === "add" ? "Add" : "Edit"} — ${s.target}**`);
    lines.push(`${s.title}`);
    lines.push(`> ${s.rationale}`);
    lines.push("");
  });
  lines.push("_Posted by Doc Suite — keeping documentation in step with the code._");
  return lines.join("\n");
}
