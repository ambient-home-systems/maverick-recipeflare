// Running a program: yt-dlp, and later ffmpeg and gallery-dl. Each is given
// its arguments as a list and is never started through a shell.

import { execFile } from "node:child_process";

export type RunResult = {
  /** The exit code, or null when the program could not be started or was killed. */
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

export type Run = (program: string, args: string[], timeoutMs: number) => Promise<RunResult>;

/** The real thing. Tests hand the server a stand-in. */
export const runProgram: Run = (program, args, timeoutMs) =>
  new Promise((resolve) => {
    execFile(
      program,
      args,
      { timeout: timeoutMs, killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ code: 0, stdout, stderr, timedOut: false });
          return;
        }
        const timedOut = error.killed === true && error.signal === "SIGKILL";
        const code = typeof error.code === "number" ? error.code : null;
        // A program that could not be started says so in its error, not on stderr.
        const said = stderr !== "" ? stderr : String(error.message);
        resolve({ code, stdout, stderr: said, timedOut });
      },
    );
  });

/** The version a program reports, or "unknown". */
export async function versionOf(run: Run, program: string): Promise<string> {
  const result = await run(program, ["--version"], 15_000);
  const line = result.code === 0 ? result.stdout.trim().split("\n")[0] : undefined;
  return line !== undefined && line !== "" ? line.slice(0, 40) : "unknown";
}
