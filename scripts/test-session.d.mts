export interface TestSessionDeps {
  /** Repository root holding `wrangler.jsonc`. */
  cwd?: string;
  /** Directory for browser-state files (outside the repository). */
  stateDir?: string;
  env?: Record<string, string | undefined>;
  /** Runs `wrangler <args>` and returns stdout; throws on failure. */
  runWrangler?: (args: string[]) => string;
  out?: (line: string) => void;
  err?: (line: string) => void;
}

/** Runs the CLI and returns its exit code. */
export function runTestSession(argv: string[], deps?: TestSessionDeps): Promise<number>;
