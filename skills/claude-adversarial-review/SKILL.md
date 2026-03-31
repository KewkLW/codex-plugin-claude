---
name: claude-adversarial-review
description: Run an adversarial security-focused code review using Claude Code
triggers:
  - claude adversarial review
  - claude security review
  - adversarial review with claude
  - attack surface review
tools:
  - Bash
  - Read
---

# Claude Adversarial Review

Use this skill to run a skeptical, security-focused adversarial review using Claude Code. Claude adopts an attacker mindset and systematically probes for vulnerabilities.

## How to use

```bash
node "$PLUGIN_DIR/scripts/claude-companion.mjs" adversarial-review [options]
```

### Options

- `--diff <ref>` — Git ref to diff against (default: HEAD)
- `--model <model>` — Claude model: `opus`, `sonnet`, `haiku` (default: `opus` for adversarial)
- `--focus <area>` — Focus area: `injection`, `auth`, `crypto`, `logic`, `all` (default: `all`)
- `--background` — Run in background

### Output

Returns structured JSON with:
- **verdict**: PASS / FAIL / NEEDS_INVESTIGATION
- **risk_level**: LOW / MEDIUM / HIGH / CRITICAL
- **findings**: Array of issues with severity, confidence, CWE references, and fix recommendations
- **attack_surface_summary**: Overview of exposed attack surface
- **next_steps**: Recommended follow-up actions

### Workflow

1. Get the diff
2. Run the adversarial review with `--output-format json` and the adversarial prompt
3. Parse the structured output
4. Present findings sorted by severity
5. For FAIL verdicts, emphasize that changes should NOT be merged without addressing critical findings

### Example

```bash
# Full adversarial review of current changes
node "$PLUGIN_DIR/scripts/claude-companion.mjs" adversarial-review

# Focus on injection vulnerabilities
node "$PLUGIN_DIR/scripts/claude-companion.mjs" adversarial-review --focus injection

# Review branch vs main
node "$PLUGIN_DIR/scripts/claude-companion.mjs" adversarial-review --diff main
```
