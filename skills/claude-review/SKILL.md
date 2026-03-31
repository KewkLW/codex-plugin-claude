---
name: claude-review
description: Run a code review using Claude Code (Anthropic's Opus/Sonnet models)
triggers:
  - claude review
  - review with claude
  - claude code review
tools:
  - Bash
  - Read
---

# Claude Code Review

Use this skill to delegate a code review to Claude Code. Claude will review the current diff using Anthropic's models (Opus 4.6 by default).

## How to use

Run the companion script to perform the review:

```bash
node "$PLUGIN_DIR/scripts/claude-companion.mjs" review [options]
```

### Options

- `--diff <ref>` — Git ref to diff against (default: HEAD for staged+unstaged, or main/master for branch reviews)
- `--model <model>` — Claude model to use: `opus`, `sonnet`, or `haiku` (default: `sonnet`)
- `--background` — Run the review in the background and return a job ID

### Workflow

1. Check the size of the diff first with `git diff --stat` to gauge scope
2. For small diffs (< 500 lines): run in foreground, show results inline
3. For large diffs (> 500 lines): suggest running in background
4. Present Claude's review findings to the user clearly
5. If Claude found critical issues, highlight them prominently

### Example

```bash
# Review staged + unstaged changes
node "$PLUGIN_DIR/scripts/claude-companion.mjs" review

# Review current branch vs main
node "$PLUGIN_DIR/scripts/claude-companion.mjs" review --diff main

# Run in background
node "$PLUGIN_DIR/scripts/claude-companion.mjs" review --background
```

After a background review completes, retrieve results with:
```bash
node "$PLUGIN_DIR/scripts/claude-companion.mjs" result <job-id>
```
