import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const MODEL = process.env.JOBTRACK_MODEL ?? "opus";
const TIMEOUT_MS = 5 * 60_000;

/** A problem worded for the person using the app. */
export class ClaudeError extends Error {}

const SIGN_IN = "Claude Code needs you to sign in again. Open Terminal, run “claude”, type /login, then try again here.";

function command() {
  const own = path.join(homedir(), ".local/bin/claude");
  return existsSync(own) ? own : "claude";
}

function explain(detail: string): ClaudeError {
  if (/log ?in|sign in|authenticat|oauth|credential|401/i.test(detail)) return new ClaudeError(SIGN_IN);
  if (/usage limit|rate limit|limit reached|hit your .*limit|429/i.test(detail))
    return new ClaudeError(`You’ve reached your Claude usage limit. ${detail.slice(0, 200)}`);
  return new ClaudeError(`Claude couldn’t finish this. ${detail.slice(0, 300) || "Try again."}`);
}

/** Asks Claude, through the Claude Code login, for an answer in the shape of `schema`. All tools are off. */
export function askClaude<T>(system: string, prompt: string, schema: object): Promise<T> {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  delete env.ANTHROPIC_API_KEY;
  return new Promise((resolve, reject) => {
    const child = spawn(
      command(),
      ["-p", "--output-format", "json", "--model", MODEL, "--tools", "", "--strict-mcp-config", "--setting-sources", "",
        "--no-session-persistence", "--system-prompt", system, "--json-schema", JSON.stringify(schema)],
      { cwd: tmpdir(), env },
    );
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, TIMEOUT_MS);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.stdin.on("error", () => {}); // The close handler reports why it stopped reading.
    child.on("error", (e: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      reject(new ClaudeError(e.code === "ENOENT" ? "Claude Code isn’t installed on this Mac." : `Couldn’t start Claude Code. ${e.message}`));
    });
    child.on("close", () => {
      clearTimeout(timer);
      if (timedOut) return reject(new ClaudeError("Claude took longer than five minutes. Try again."));
      let reply: { is_error?: boolean; result?: string; structured_output?: T };
      try {
        reply = JSON.parse(out);
      } catch {
        return reject(explain(err || out));
      }
      if (reply.is_error || !reply.structured_output) return reject(explain(reply.result ?? err));
      resolve(reply.structured_output);
    });
    child.stdin.end(prompt);
  });
}
