#!/usr/bin/env node

/**
 * Session lifecycle hook — runs on SessionStart and SessionEnd.
 *
 * SessionStart: Sets up environment variables for the companion script.
 * SessionEnd:   Cleans up any running background jobs.
 */

import { listJobs, cancelJob, isJobRunning } from "./lib/claude-cli.mjs";

const event = process.argv[2];

if (event === "session-start") {
  // Nothing special needed for now — Claude CLI uses its own auth.
  // Future: could warm up a connection or validate auth.
  process.exit(0);
}

if (event === "session-end") {
  // Cancel any still-running background jobs
  const jobs = await listJobs();
  const running = [];

  for (const job of jobs) {
    if (job.status === "running" && (await isJobRunning(job.id))) {
      running.push(job);
    }
  }

  if (running.length > 0) {
    console.error(
      `[claude-plugin] Cleaning up ${running.length} running job(s)...`,
    );
    for (const job of running) {
      await cancelJob(job.id);
    }
  }

  process.exit(0);
}

console.error(`Unknown lifecycle event: ${event}`);
process.exit(1);
