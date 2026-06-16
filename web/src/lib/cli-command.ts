// Resolves how to invoke the qa-runner CLI from a web API route.
//
// In the published companion UI, `qa-runner ui` sets QA_RUNNER_CLI to the absolute
// path of the compiled CLI (dist/cli.js), which we run with `node`. In local dev the
// var is unset, so we fall back to running the TypeScript source via tsx from the repo.
export function cliInvocation(): { cmd: string; baseArgs: string[] } {
  const cliPath = process.env.QA_RUNNER_CLI;
  if (cliPath) return { cmd: 'node', baseArgs: [cliPath] };
  return { cmd: 'npx', baseArgs: ['tsx', 'src/cli.ts'] };
}
