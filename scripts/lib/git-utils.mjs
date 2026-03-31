/**
 * Git utilities for gathering diff context.
 */

import { execFileSync } from "node:child_process";

function git(args, cwd) {
  try {
    return execFileSync("git", args, {
      cwd: cwd || process.cwd(),
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024, // 10MB for large diffs
    }).trim();
  } catch {
    return "";
  }
}

/**
 * Check if cwd is inside a git repo.
 */
export function isGitRepo(cwd) {
  return git(["rev-parse", "--is-inside-work-tree"], cwd) === "true";
}

/**
 * Get the default branch (main or master).
 */
export function getDefaultBranch(cwd) {
  // Check remote HEAD
  const remote = git(
    ["symbolic-ref", "refs/remotes/origin/HEAD", "--short"],
    cwd,
  );
  if (remote) return remote.replace("origin/", "");

  // Fallback: check if main or master exists
  const branches = git(["branch", "--list", "main", "master"], cwd);
  if (branches.includes("main")) return "main";
  if (branches.includes("master")) return "master";
  return "main";
}

/**
 * Get current branch name.
 */
export function getCurrentBranch(cwd) {
  return git(["branch", "--show-current"], cwd);
}

/**
 * Get diff — staged + unstaged by default, or against a ref.
 */
export function getDiff(ref, cwd) {
  if (ref) {
    return git(["diff", ref], cwd);
  }
  // Combined staged + unstaged
  const staged = git(["diff", "--cached"], cwd);
  const unstaged = git(["diff"], cwd);
  return [staged, unstaged].filter(Boolean).join("\n");
}

/**
 * Get diff stats (short summary).
 */
export function getDiffStats(ref, cwd) {
  if (ref) {
    return git(["diff", "--stat", ref], cwd);
  }
  const staged = git(["diff", "--stat", "--cached"], cwd);
  const unstaged = git(["diff", "--stat"], cwd);
  return [staged, unstaged].filter(Boolean).join("\n");
}

/**
 * Count lines changed.
 */
export function countDiffLines(ref, cwd) {
  const diff = getDiff(ref, cwd);
  return diff.split("\n").length;
}

/**
 * Get recent commit log.
 */
export function getRecentLog(count = 10, cwd) {
  return git(
    ["log", `--oneline`, `-${count}`, "--no-decorate"],
    cwd,
  );
}
