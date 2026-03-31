#!/usr/bin/env node

/**
 * claude-companion.mjs — Main orchestrator for the Claude Code plugin for Codex.
 *
 * Subcommands:
 *   setup              Check Claude CLI is installed and authenticated
 *   review             Run a code review via Claude
 *   adversarial-review Run an adversarial security review via Claude
 *   task               Delegate a task to Claude
 *   status             Check background job status
 *   result <job-id>    Get background job output
 *   cancel <job-id>    Cancel a running background job
 *
 * Usage:
 *   node claude-companion.mjs <subcommand> [options] [-- <prompt>]
 */

import { readFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  runForeground,
  runBackground,
  getJobMeta,
  getJobOutput,
  listJobs,
  cancelJob,
  isJobRunning,
  getClaudeBin,
} from "./lib/claude-cli.mjs";
import {
  isGitRepo,
  getDiff,
  getDiffStats,
  countDiffLines,
  getDefaultBranch,
  getCurrentBranch,
} from "./lib/git-utils.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = join(__dirname, "..");

// ─── Argument parsing ────────────────────────────────────────────────

function parseArgs(argv) {
  const args = argv.slice(2);
  const subcommand = args[0];
  const opts = {};
  const positional = [];
  let promptParts = [];
  let pastSeparator = false;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--") {
      pastSeparator = true;
      continue;
    }
    if (pastSeparator) {
      promptParts.push(args[i]);
      continue;
    }
    if (args[i].startsWith("--")) {
      const key = args[i].slice(2);
      // Boolean flags
      if (key === "background" || key === "verbose") {
        opts[key] = true;
      } else {
        opts[key] = args[++i];
      }
    } else {
      positional.push(args[i]);
    }
  }

  opts.prompt = promptParts.join(" ");
  return { subcommand, opts, positional };
}

// ─── Prompt loading ──────────────────────────────────────────────────

async function loadPrompt(name) {
  const promptPath = join(PLUGIN_ROOT, "prompts", `${name}.md`);
  try {
    return await readFile(promptPath, "utf-8");
  } catch {
    return null;
  }
}

// ─── Subcommands ─────────────────────────────────────────────────────

async function cmdSetup() {
  const bin = getClaudeBin();
  console.log(`Claude binary: ${bin}`);

  try {
    const { stdout, exitCode } = await runForeground("Say hello in one sentence.", {
      model: "haiku",
      budget: 0.01,
    });
    if (exitCode === 0) {
      console.log("✓ Claude Code is working.");
      console.log(`  Response: ${stdout.slice(0, 100)}`);
    } else {
      console.error("✗ Claude CLI returned non-zero exit code.");
      console.error("  Make sure you're authenticated: claude auth");
      process.exit(1);
    }
  } catch (err) {
    console.error(`✗ Failed to run Claude CLI: ${err.message}`);
    console.error("  Install Claude Code: npm install -g @anthropic-ai/claude-code");
    process.exit(1);
  }
}

async function cmdReview(opts) {
  if (!isGitRepo()) {
    console.error("Error: Not inside a git repository.");
    process.exit(1);
  }

  const ref = opts.diff || null;
  const model = opts.model || "sonnet";
  const stats = getDiffStats(ref);

  if (!stats) {
    console.log("No changes to review.");
    return;
  }

  const lineCount = countDiffLines(ref);
  console.log(`Reviewing ${lineCount} lines of diff (model: ${model})...`);
  console.log(stats);
  console.log("");

  const diff = getDiff(ref);
  const reviewPrompt = await loadPrompt("review");
  const branch = getCurrentBranch();
  const base = ref || getDefaultBranch();

  const fullPrompt = [
    reviewPrompt,
    "",
    `## Context`,
    `- Branch: ${branch}`,
    `- Comparing against: ${base}`,
    "",
    "## Diff",
    "```diff",
    diff,
    "```",
  ].join("\n");

  if (opts.background) {
    const { jobId } = await runBackground(fullPrompt, { model });
    console.log(`Background review started: ${jobId}`);
    console.log(`Check status: node claude-companion.mjs status`);
    console.log(`Get result:   node claude-companion.mjs result ${jobId}`);
    return;
  }

  const { stdout, exitCode } = await runForeground(fullPrompt, {
    model,
    onStdout: (chunk) => process.stdout.write(chunk),
  });

  if (exitCode !== 0) {
    console.error("\nReview failed. Check Claude CLI authentication.");
    process.exit(1);
  }
}

async function cmdAdversarialReview(opts) {
  if (!isGitRepo()) {
    console.error("Error: Not inside a git repository.");
    process.exit(1);
  }

  const ref = opts.diff || null;
  const model = opts.model || "opus";
  const focus = opts.focus || "all";

  const diff = getDiff(ref);
  if (!diff) {
    console.log("No changes to review.");
    return;
  }

  const lineCount = countDiffLines(ref);
  console.log(
    `Adversarial review: ${lineCount} lines, model: ${model}, focus: ${focus}`,
  );

  const reviewPrompt = await loadPrompt("adversarial-review");
  const branch = getCurrentBranch();

  let focusInstruction = "";
  if (focus !== "all") {
    focusInstruction = `\n\n## Focus Area\nPrioritize your review on: **${focus}**. Still check other categories but spend most effort on ${focus}.`;
  }

  const fullPrompt = [
    reviewPrompt,
    focusInstruction,
    "",
    `## Context`,
    `- Branch: ${branch}`,
    `- Diff base: ${ref || "working tree"}`,
    "",
    "## Diff",
    "```diff",
    diff,
    "```",
  ].join("\n");

  // Load the JSON schema for structured output
  let schema;
  try {
    const schemaRaw = await readFile(
      join(PLUGIN_ROOT, "schemas", "review-output.schema.json"),
      "utf-8",
    );
    schema = schemaRaw;
  } catch {
    schema = null;
  }

  if (opts.background) {
    const { jobId } = await runBackground(fullPrompt, {
      model,
      outputFormat: schema ? "json" : "text",
      jsonSchema: schema,
    });
    console.log(`Background adversarial review started: ${jobId}`);
    return;
  }

  const claudeOpts = { model };
  if (schema) {
    claudeOpts.outputFormat = "json";
    claudeOpts.jsonSchema = schema;
  }

  const { stdout, exitCode } = await runForeground(fullPrompt, claudeOpts);

  if (exitCode !== 0) {
    console.error("\nAdversarial review failed.");
    process.exit(1);
  }

  // Try to parse structured output
  if (schema) {
    try {
      const result = JSON.parse(stdout);
      printAdversarialResult(result);
      return;
    } catch {
      // Fall through to raw output
    }
  }

  console.log(stdout);
}

function printAdversarialResult(result) {
  const verdictColors = {
    PASS: "\x1b[32m",
    FAIL: "\x1b[31m",
    NEEDS_INVESTIGATION: "\x1b[33m",
  };
  const reset = "\x1b[0m";

  const color = verdictColors[result.verdict] || "";
  console.log(`\nVerdict: ${color}${result.verdict}${reset}`);
  console.log(`Risk Level: ${result.risk_level}`);

  if (result.findings && result.findings.length > 0) {
    console.log(`\nFindings (${result.findings.length}):`);
    for (const f of result.findings) {
      const sevColor =
        f.severity === "critical" || f.severity === "high"
          ? "\x1b[31m"
          : f.severity === "medium"
            ? "\x1b[33m"
            : "\x1b[37m";
      console.log(
        `  ${sevColor}[${f.severity.toUpperCase()}]${reset} ${f.id}: ${f.title}`,
      );
      console.log(`    ${f.description}`);
      if (f.location) console.log(`    Location: ${f.location}`);
      if (f.recommendation) console.log(`    Fix: ${f.recommendation}`);
      if (f.cwe) console.log(`    ${f.cwe}`);
      console.log("");
    }
  } else {
    console.log("\nNo findings.");
  }

  if (result.attack_surface_summary) {
    console.log(`Attack Surface: ${result.attack_surface_summary}`);
  }

  if (result.next_steps && result.next_steps.length > 0) {
    console.log("\nNext Steps:");
    for (const step of result.next_steps) {
      console.log(`  - ${step}`);
    }
  }
}

async function cmdTask(opts) {
  const prompt = opts.prompt;
  if (!prompt) {
    console.error(
      'Error: No prompt provided. Use: task [options] -- "your prompt here"',
    );
    process.exit(1);
  }

  const model = opts.model || "sonnet";
  const tools = opts.tools || "full";
  const budget = opts.budget ? parseFloat(opts.budget) : undefined;

  console.log(`Delegating to Claude (model: ${model}, tools: ${tools})...`);

  const claudeOpts = { model, tools, budget };

  if (opts.background) {
    const { jobId } = await runBackground(prompt, claudeOpts);
    console.log(`Background task started: ${jobId}`);
    console.log(`Check status: node claude-companion.mjs status`);
    console.log(`Get result:   node claude-companion.mjs result ${jobId}`);
    return;
  }

  const { stdout, exitCode } = await runForeground(prompt, {
    ...claudeOpts,
    onStdout: (chunk) => process.stdout.write(chunk),
  });

  if (exitCode !== 0) {
    console.error("\nTask failed.");
    process.exit(1);
  }
}

async function cmdStatus() {
  const jobs = await listJobs();
  if (jobs.length === 0) {
    console.log("No jobs found.");
    return;
  }

  console.log(`Jobs (${jobs.length}):\n`);

  for (const job of jobs) {
    // Refresh running status
    if (job.status === "running") {
      await isJobRunning(job.id);
    }

    const statusIcon =
      job.status === "running"
        ? "⏳"
        : job.status === "completed"
          ? "✓"
          : job.status === "cancelled"
            ? "⊘"
            : "✗";

    console.log(`  ${statusIcon} ${job.id}  [${job.status}]  ${job.model}`);
    console.log(`    Started: ${job.startedAt}`);
    if (job.completedAt) console.log(`    Finished: ${job.completedAt}`);
    console.log("");
  }
}

async function cmdResult(jobId) {
  if (!jobId) {
    console.error("Error: Provide a job ID. Usage: result <job-id>");
    process.exit(1);
  }

  const meta = await getJobMeta(jobId);
  if (!meta) {
    console.error(`Job ${jobId} not found.`);
    process.exit(1);
  }

  // Refresh status if still marked running
  if (meta.status === "running") {
    const running = await isJobRunning(jobId);
    if (running) {
      console.log(`Job ${jobId} is still running...`);
      return;
    }
  }

  console.log(`Job ${jobId} — ${meta.status}`);
  console.log(`Model: ${meta.model} | Started: ${meta.startedAt}`);
  if (meta.completedAt) console.log(`Completed: ${meta.completedAt}`);
  console.log("\n--- Output ---\n");

  const output = await getJobOutput(jobId);
  if (output) {
    console.log(output);
  } else {
    console.log("(no output)");
  }
}

async function cmdCancel(jobId) {
  if (!jobId) {
    console.error("Error: Provide a job ID. Usage: cancel <job-id>");
    process.exit(1);
  }

  const result = await cancelJob(jobId);
  if (result.success) {
    console.log(`Job ${jobId} cancelled.`);
  } else {
    console.error(`Failed to cancel: ${result.error}`);
  }
}

// ─── Main ────────────────────────────────────────────────────────────

const { subcommand, opts, positional } = parseArgs(process.argv);

switch (subcommand) {
  case "setup":
    await cmdSetup();
    break;
  case "review":
    await cmdReview(opts);
    break;
  case "adversarial-review":
    await cmdAdversarialReview(opts);
    break;
  case "task":
    await cmdTask(opts);
    break;
  case "status":
    await cmdStatus();
    break;
  case "result":
    await cmdResult(positional[0] || opts.id);
    break;
  case "cancel":
    await cmdCancel(positional[0] || opts.id);
    break;
  default:
    console.log(`codex-plugin-claude — Claude Code companion for Codex CLI

Usage: node claude-companion.mjs <command> [options]

Commands:
  setup                         Check Claude CLI installation
  review [--diff <ref>]         Code review via Claude
  adversarial-review [--diff]   Security-focused adversarial review
  task [--background] -- "..."  Delegate a task to Claude
  status                        List background jobs
  result <job-id>               Get job output
  cancel <job-id>               Cancel a running job

Options:
  --model <model>       opus, sonnet, haiku (default varies by command)
  --background          Run in background
  --diff <ref>          Git ref to diff against
  --tools <preset>      read-only, full, or comma-separated list
  --focus <area>        For adversarial: injection, auth, crypto, logic, all
  --budget <usd>        Max spend in USD
`);
    break;
}
