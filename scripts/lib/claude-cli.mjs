/**
 * Claude CLI wrapper — spawns `claude` in print mode and captures output.
 *
 * Handles both foreground (blocking) and background (detached) execution.
 */

import { spawn } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

const MODEL_ALIASES = {
  opus: "opus",
  sonnet: "sonnet",
  haiku: "haiku",
};

const TOOL_PRESETS = {
  "read-only": "Read,Bash(git:*),Grep,Glob",
  full: "default",
};

/**
 * Resolve the claude binary path.
 * Prefers CLAUDE_BIN env var, then falls back to `claude` on PATH.
 */
export function getClaudeBin() {
  return process.env.CLAUDE_BIN || "claude";
}

/** Windows .cmd shims require shell: true to spawn. */
function spawnOpts(base) {
  if (process.platform === "win32") base.shell = true;
  return base;
}

/**
 * Build the argument array for a `claude -p` invocation.
 */
export function buildArgs(prompt, options = {}) {
  const args = ["-p"];

  // Model
  if (options.model) {
    const model = MODEL_ALIASES[options.model] || options.model;
    args.push("--model", model);
  }

  // Output format
  const format = options.outputFormat || "text";
  args.push("--output-format", format);

  // Tools
  if (options.tools) {
    const resolved = TOOL_PRESETS[options.tools] || options.tools;
    if (resolved !== "default") {
      args.push("--allowedTools", resolved);
    }
  }

  // Budget
  if (options.budget) {
    args.push("--max-budget-usd", String(options.budget));
  }

  // System prompt override
  if (options.systemPrompt) {
    args.push("--system-prompt", options.systemPrompt);
  }

  // Append system prompt
  if (options.appendSystemPrompt) {
    args.push("--append-system-prompt", options.appendSystemPrompt);
  }

  // JSON schema for structured output
  if (options.jsonSchema) {
    args.push(
      "--json-schema",
      typeof options.jsonSchema === "string"
        ? options.jsonSchema
        : JSON.stringify(options.jsonSchema),
    );
  }

  // Skip permissions for non-interactive use
  args.push("--dangerously-skip-permissions");

  // The prompt itself
  args.push(prompt);

  return args;
}

/**
 * Run Claude in foreground (blocking). Returns { stdout, stderr, exitCode }.
 */
export async function runForeground(prompt, options = {}) {
  const bin = getClaudeBin();
  const args = buildArgs(prompt, options);

  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, spawnOpts({
      stdio: ["ignore", "pipe", "pipe"],
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...(options.env || {}) },
    }));

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
      if (options.onStdout) options.onStdout(chunk.toString());
    });

    proc.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (options.onStderr) options.onStderr(chunk.toString());
    });

    proc.on("error", reject);

    proc.on("close", (code) => {
      resolve({ stdout: stdout.trim(), stderr: stderr.trim(), exitCode: code });
    });
  });
}

/**
 * Run Claude in background (detached). Returns a job descriptor.
 */
export async function runBackground(prompt, options = {}) {
  const jobId = randomUUID().slice(0, 8);
  const jobDir = join(
    tmpdir(),
    "codex-plugin-claude",
    "jobs",
    jobId,
  );
  await mkdir(jobDir, { recursive: true });

  const bin = getClaudeBin();
  const args = buildArgs(prompt, options);

  // Write the prompt to a file for reference
  await writeFile(join(jobDir, "prompt.txt"), prompt);

  // Write job metadata
  const meta = {
    id: jobId,
    status: "running",
    startedAt: new Date().toISOString(),
    model: options.model || "sonnet",
    cwd: options.cwd || process.cwd(),
    pid: null,
  };

  const { openSync, closeSync } = await import("node:fs");

  const stdoutFd = openSync(join(jobDir, "stdout.log"), "w");
  const stderrFd = openSync(join(jobDir, "stderr.log"), "w");

  const proc = spawn(bin, args, spawnOpts({
    stdio: ["ignore", stdoutFd, stderrFd],
    cwd: options.cwd || process.cwd(),
    detached: true,
    env: { ...process.env, ...(options.env || {}) },
  }));

  meta.pid = proc.pid;
  await writeFile(join(jobDir, "meta.json"), JSON.stringify(meta, null, 2));

  proc.unref();
  closeSync(stdoutFd);
  closeSync(stderrFd);

  // Monitor completion in a fire-and-forget manner
  proc.on("close", async (code) => {
    try {
      const metaRaw = await readFile(join(jobDir, "meta.json"), "utf-8");
      const m = JSON.parse(metaRaw);
      m.status = code === 0 ? "completed" : "failed";
      m.exitCode = code;
      m.completedAt = new Date().toISOString();
      await writeFile(join(jobDir, "meta.json"), JSON.stringify(m, null, 2));
    } catch {
      // best effort
    }
  });

  return { jobId, jobDir, pid: proc.pid };
}

/**
 * Get the job directory for a given job ID.
 */
export function getJobDir(jobId) {
  return join(tmpdir(), "codex-plugin-claude", "jobs", jobId);
}

/**
 * Read job metadata.
 */
export async function getJobMeta(jobId) {
  const metaPath = join(getJobDir(jobId), "meta.json");
  try {
    const raw = await readFile(metaPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Read job output (stdout log).
 */
export async function getJobOutput(jobId) {
  const outPath = join(getJobDir(jobId), "stdout.log");
  try {
    return await readFile(outPath, "utf-8");
  } catch {
    return null;
  }
}

/**
 * List all jobs.
 */
export async function listJobs() {
  const { readdir } = await import("node:fs/promises");
  const jobsDir = join(tmpdir(), "codex-plugin-claude", "jobs");
  try {
    const entries = await readdir(jobsDir);
    const jobs = [];
    for (const entry of entries) {
      const meta = await getJobMeta(entry);
      if (meta) jobs.push(meta);
    }
    return jobs.sort(
      (a, b) => new Date(b.startedAt) - new Date(a.startedAt),
    );
  } catch {
    return [];
  }
}

/**
 * Cancel a running job by killing its process.
 */
export async function cancelJob(jobId) {
  const meta = await getJobMeta(jobId);
  if (!meta) return { success: false, error: "Job not found" };
  if (meta.status !== "running")
    return { success: false, error: `Job is ${meta.status}` };

  try {
    process.kill(meta.pid, "SIGTERM");
    meta.status = "cancelled";
    meta.completedAt = new Date().toISOString();
    await writeFile(
      join(getJobDir(jobId), "meta.json"),
      JSON.stringify(meta, null, 2),
    );
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Check if a job's process is still running.
 */
export async function isJobRunning(jobId) {
  const meta = await getJobMeta(jobId);
  if (!meta || meta.status !== "running") return false;
  try {
    process.kill(meta.pid, 0);
    return true;
  } catch {
    // Process no longer exists — update meta
    meta.status = "failed";
    meta.completedAt = new Date().toISOString();
    meta.error = "Process exited unexpectedly";
    await writeFile(
      join(getJobDir(jobId), "meta.json"),
      JSON.stringify(meta, null, 2),
    );
    return false;
  }
}
