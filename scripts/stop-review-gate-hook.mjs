#!/usr/bin/env node

/**
 * Stop review gate hook (disabled by default).
 *
 * When enabled, this hook runs before Codex stops its session.
 * It asks Claude to review Codex's last response and decide
 * whether to ALLOW or BLOCK the stop.
 *
 * WARNING: This can create a long-running Codex/Claude loop.
 * Enable with caution by setting "enabled": true in hooks.json.
 */

import { runForeground } from "./lib/claude-cli.mjs";

// The hook receives the session context via stdin
let input = "";
for await (const chunk of process.stdin) {
  input += chunk;
}

let context;
try {
  context = JSON.parse(input);
} catch {
  // If we can't parse input, allow the stop
  process.exit(0);
}

const lastResponse = context?.lastResponse || context?.output || "";

if (!lastResponse) {
  // No response to review — allow stop
  process.exit(0);
}

const reviewPrompt = `You are a code review gate. Review the following AI agent output and decide if the work is complete and correct.

## Agent Output
${lastResponse.slice(0, 8000)}

## Decision
Respond with exactly one word: ALLOW or BLOCK

- ALLOW: The work appears complete, correct, and safe to ship
- BLOCK: There are significant issues, incomplete work, or potential bugs

Your response (one word):`;

try {
  const { stdout, exitCode } = await runForeground(reviewPrompt, {
    model: "sonnet",
    budget: 0.05,
  });

  const decision = stdout.trim().toUpperCase();

  if (decision.includes("BLOCK")) {
    console.error("[claude-gate] Claude flagged issues with the output.");
    console.error("[claude-gate] Review: " + stdout.trim());
    process.exit(1); // Non-zero blocks the stop
  }

  // ALLOW — let the session stop
  process.exit(0);
} catch {
  // If Claude fails, don't block the session
  process.exit(0);
}
