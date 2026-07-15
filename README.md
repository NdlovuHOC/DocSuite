# Doc Suite

A Next.js tool that keeps a repository's documentation in step with its pull
requests. Point it at a repo and a PR, and it reads the diff and PR comments,
compares them against your baseline documentation, and proposes the additions
or edits the docs need — then (on an explicit click) posts them as a comment
addressed to the PR author.

## Status

**Phase 1 — the tool.** GitHub integration, in-app configuration, the baseline
documentation store (local, or a **Confluence Cloud** page), logging, and the
analyze → suggest → comment flow are all working end-to-end. The
documentation-gap analysis currently runs a deterministic heuristic behind the
`analyzeDocGaps` interface in [`lib/analyzer.ts`](lib/analyzer.ts).

**Phase 2 — the AI agent (planned).** The analysis seam is designed to be
replaced by a **Bedrock AgentCore** agent, with the wider app moving onto AWS
(SSM/Secrets Manager for config, S3 for docs, CloudWatch for logs). Those
backends are isolated behind `lib/store`, `lib/docs`, and `lib/logger`, so the
swap is localized.

## Configuration lives in the app

There are **no `.env` files for secrets**. Open **Settings** in the app, paste a
GitHub token, and name the repo — the token is validated against the repo, then
stored under a gitignored `.doc-suite/` directory (mode 0600). It's never logged
and never sent to the browser (the UI only sees a masked value).

GitHub token scopes:

- `Contents: read` — to read the PR and its diff.
- `Pull requests: write` — to post the suggestion comment.

### Documentation source: local or Confluence

By default the baseline docs are the local, in-app-editable document. To check
PRs against Confluence instead, connect a **Confluence Cloud** page under
**Settings → Documentation source**: site URL, Atlassian email, an API token,
and a page URL or ID. Auth is HTTP Basic (email + token), stored in-app like the
GitHub token; access is read-only. When connected, analysis pulls that page
live (falling back to the local doc if a fetch fails).

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
```

1. **Settings** -> connect a repository.
2. **Documentation** -> paste/adjust the baseline docs for that repo.
3. **Analyze** -> enter a PR number, review the 3 suggested additions/edits, and
   optionally post them to the PR.

## Layout

```
app/
  page.tsx                 Analyze dashboard
  settings/page.tsx        Connect a repo (token + owner/name)
  documentation/page.tsx   Edit the baseline documentation
  api/
    config/route.ts        GET/POST connection (validates repo access)
    documentation/route.ts GET/PUT baseline documentation
    analyze/route.ts       POST { pr } -> suggestions + comment preview
    comment/route.ts       POST { pr, body } -> post comment to the PR
    logs/route.ts          GET recent activity log
lib/
  github.ts                GitHub REST client (fetch, no SDK)
  analyzer.ts              Doc-gap analysis - Bedrock AgentCore seam
  store.ts                 App config (token + repo) - SSM/Secrets later
  docs.ts                  Baseline documentation store - S3 later
  logger.ts                Structured logging - CloudWatch later
docs/documentation.md      Committed seed documentation
```

## Notes

- Posting a comment is the only outward-facing action and is never automatic -
  it requires an explicit **Post to PR** click, with a full preview first.
- `.doc-suite/` (token, saved docs, logs) is gitignored.
