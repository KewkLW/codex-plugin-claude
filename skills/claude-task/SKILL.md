---
name: claude-task
description: Delegate a task to Claude Code — debugging, investigation, implementation, or analysis
triggers:
  - claude task
  - delegate to claude
  - ask claude
  - claude rescue
  - hand off to claude
tools:
  - Bash
  - Read
  - Write
---

# Claude Task Delegation

Use this skill to delegate a full task to Claude Code. Claude runs autonomously with access to the repository — it can read files, run commands, edit code, and report back.

## How to use

```bash
node "$PLUGIN_DIR/scripts/claude-companion.mjs" task [options] -- "<prompt>"
```

### Options

- `--model <model>` — Claude model: `opus`, `sonnet`, `haiku` (default: `sonnet`)
- `--background` — Run as a background job (recommended for large tasks)
- `--tools <tools>` — Restrict Claude's tools: `read-only` (Read,Bash(git:*)), `full` (all), or comma-separated list (default: `full`)
- `--budget <usd>` — Max budget in USD (default: no limit)

### Background Tasks

For tasks that may take a while, run in background:

```bash
# Start background task
node "$PLUGIN_DIR/scripts/claude-companion.mjs" task --background -- "Find and fix the memory leak in the connection pool"

# Check status
node "$PLUGIN_DIR/scripts/claude-companion.mjs" status

# Get result when done
node "$PLUGIN_DIR/scripts/claude-companion.mjs" result <job-id>

# Cancel if needed
node "$PLUGIN_DIR/scripts/claude-companion.mjs" cancel <job-id>
```

### Crafting Good Prompts

When delegating to Claude, provide:
1. **What** you want done (specific and concrete)
2. **Where** to look (file paths, function names if known)
3. **Constraints** (don't modify tests, keep backwards compat, etc.)
4. **Success criteria** (how to know it's done)

### Example

```bash
# Debug a specific issue
node "$PLUGIN_DIR/scripts/claude-companion.mjs" task -- "The /api/users endpoint returns 500 when the email contains a plus sign. Find the bug and fix it."

# Investigation
node "$PLUGIN_DIR/scripts/claude-companion.mjs" task --tools read-only -- "Trace the authentication flow from login to token validation. List every file involved and explain how sessions are managed."

# Large task in background
node "$PLUGIN_DIR/scripts/claude-companion.mjs" task --background --model opus -- "Refactor the database layer to use connection pooling. Update all callers."
```
