# codex-plugin-claude

Use Claude Code from Codex to review code or delegate tasks.

The reverse of [codex-plugin-cc](https://github.com/openai/codex-plugin-cc) — instead of using Codex from Claude Code, this lets you use Claude Code from Codex.

## Install

```bash
# From the Codex CLI
codex plugin install /path/to/codex-plugin-claude

# Or load for a single session
codex --plugin-dir /path/to/codex-plugin-claude
```

### Prerequisites

- [Codex CLI](https://github.com/openai/codex) installed
- [Claude Code](https://claude.ai/code) installed and authenticated (`claude auth`)

## Skills

### `$claude-review` — Code Review

Runs a code review on your current diff using Claude.

```
$claude-review                    # review staged + unstaged changes
$claude-review --diff main        # review current branch vs main
$claude-review --model opus       # use Opus for deeper review
$claude-review --background       # run in background
```

### `$claude-adversarial-review` — Adversarial Security Review

Skeptical, attack-surface-oriented security review with structured JSON output.

```
$claude-adversarial-review                  # full adversarial review
$claude-adversarial-review --focus injection # focus on injection vulns
$claude-adversarial-review --model opus      # always recommended for security
```

Returns structured findings with severity, confidence, CWE references, and fix recommendations.

### `$claude-task` — Task Delegation

Delegate any task to Claude for autonomous execution.

```
$claude-task -- "Find and fix the memory leak in the connection pool"
$claude-task --background -- "Refactor the auth middleware to use JWT"
$claude-task --tools read-only -- "Trace the request flow from /api/login to token issuance"
$claude-task --model opus --budget 1.00 -- "Add comprehensive error handling to the payment module"
```

## Job Management

Background tasks return a job ID. Manage them with:

```
$claude-status                    # list all jobs
$claude-result <job-id>           # get job output
$claude-cancel <job-id>           # cancel a running job
```

## Direct Script Usage

You can also call the companion script directly:

```bash
node scripts/claude-companion.mjs review --diff main
node scripts/claude-companion.mjs adversarial-review --focus auth
node scripts/claude-companion.mjs task --background -- "your prompt"
node scripts/claude-companion.mjs status
node scripts/claude-companion.mjs result abc12345
node scripts/claude-companion.mjs cancel abc12345
node scripts/claude-companion.mjs setup
```

## Stop Review Gate (Optional)

The plugin includes a disabled-by-default stop hook that asks Claude to review Codex's work before allowing the session to end. Enable it in `hooks.json` by setting `"enabled": true` on the Stop hook.

**Warning**: This can create a long-running Codex/Claude review loop.

## Architecture

```
codex-plugin-claude/
├── .codex-plugin/plugin.json       Plugin manifest
├── skills/
│   ├── claude-review/              Code review skill
│   ├── claude-adversarial-review/  Security review skill
│   └── claude-task/                Task delegation skill
├── scripts/
│   ├── claude-companion.mjs        Main orchestrator
│   ├── session-lifecycle-hook.mjs  Session start/end hooks
│   ├── stop-review-gate-hook.mjs   Optional review gate
│   └── lib/
│       ├── claude-cli.mjs          Claude CLI wrapper
│       └── git-utils.mjs           Git diff utilities
├── prompts/
│   ├── review.md                   Review prompt template
│   └── adversarial-review.md       Adversarial prompt template
├── schemas/
│   └── review-output.schema.json   Structured output schema
└── hooks.json                      Hook definitions
```

### How it works

1. Codex user invokes a skill (e.g., `$claude-review`)
2. Codex reads the `SKILL.md` instructions
3. Codex shells out to `claude-companion.mjs` via Bash
4. The companion spawns `claude -p` (print mode) with the appropriate prompt
5. Claude's response streams back into Codex's context
6. For background tasks, output is captured to temp files and retrieved later

### Communication

Unlike codex-plugin-cc which uses Codex's app-server JSON-RPC protocol, this plugin uses Claude Code's simpler CLI interface:

- **Foreground**: `claude -p "prompt"` — blocking, streams to stdout
- **Background**: `claude -p "prompt"` — detached process, output to log file
- **Structured**: `claude -p --output-format json --json-schema '...'` — typed output

## License

Apache-2.0
