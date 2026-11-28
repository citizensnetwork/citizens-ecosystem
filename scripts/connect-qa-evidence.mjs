import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const countFields = ['expected', 'unexpected', 'flaky', 'skipped'];

function readSuite(mode, runnerTemp, stepOutcome) {
  const outcome = stepOutcome || 'not_run';
  try {
    const report = JSON.parse(readFileSync(join(runnerTemp, `connect-${mode}.json`), 'utf8'));
    const { stats, suites, errors } = report;
    if (
      !Array.isArray(suites) ||
      !Array.isArray(errors) ||
      !countFields.every((field) => Number.isSafeInteger(stats?.[field]) && stats[field] >= 0) ||
      !Number.isFinite(stats.duration) ||
      stats.duration < 0 ||
      !Number.isFinite(Date.parse(stats.startTime))
    ) {
      return { mode, outcome, evidenceHealth: 'invalid' };
    }

    const [expected, unexpected, flaky, skipped] = countFields.map((field) => stats[field]);
    const evidenceHealth =
      errors.length > 0 ||
      expected + unexpected + flaky === 0 ||
      !['success', 'failure'].includes(outcome)
        ? 'incomplete'
        : outcome === 'success' && unexpected > 0
          ? 'invalid'
          : 'valid';
    return {
      mode,
      outcome,
      evidenceHealth,
      expected,
      unexpected,
      flaky,
      skipped,
      durationMs: stats.duration,
      startedAt: stats.startTime,
      runnerErrorCount: errors.length,
    };
  } catch (error) {
    return { mode, outcome, evidenceHealth: error.code === 'ENOENT' ? 'missing' : 'invalid' };
  }
}

const env = process.env;
const evidence = {
  schemaVersion: 2,
  runId: env.GITHUB_RUN_ID,
  attempt: env.GITHUB_RUN_ATTEMPT,
  revision: env.GITHUB_SHA,
  event: env.GITHUB_EVENT_NAME,
  ref: env.GITHUB_REF,
  revisionKind: env.GITHUB_EVENT_NAME === 'pull_request' ? 'pull_request_merge' : 'ref_commit',
  ...(env.CONNECT_PR_HEAD_SHA ? { pullRequestHead: env.CONNECT_PR_HEAD_SHA } : {}),
  ...(env.CONNECT_PR_BASE_SHA ? { pullRequestBase: env.CONNECT_PR_BASE_SHA } : {}),
  environment: 'local-mocked-chromium',
  generatedAt: new Date().toISOString(),
  suites: [
    readSuite('root', env.RUNNER_TEMP, env.CONNECT_ROOT_OUTCOME),
    readSuite('prefix', env.RUNNER_TEMP, env.CONNECT_PREFIX_OUTCOME),
  ],
};
const json = JSON.stringify(evidence, null, 2);
writeFileSync(join(env.RUNNER_TEMP, 'connect-qa-summary.json'), json + '\n');
console.log('CONNECT_QA_EVIDENCE ' + JSON.stringify(evidence));
appendFileSync(env.GITHUB_STEP_SUMMARY, '## Connect QA evidence\n\n```json\n' + json + '\n```\n');
