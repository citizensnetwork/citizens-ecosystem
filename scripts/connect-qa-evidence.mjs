import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const countFields = ['expected', 'unexpected', 'flaky', 'skipped'];

// Scenario IDs match docs/CONNECT_QA_OPERATING_MODEL.md. These are spec-level
// evidence links, not verdicts on the whole scenario.
const scenarioSpecs = {
  'CC-01': ['routing', 'loading-splash', 'cold-entry', 'base-path', 'email-code-signin', 'qa-guest-journey'],
  'CC-02': ['map-v2', 'map-v2-nav-explore', 'map-v2-tilt', 'pinch-zoom', 'map-attribution'],
  'CC-03': ['explore-surface', 'explore-when', 'explore-scope', 'map-v2-nearby', 'qa-geo'],
  'CC-04': ['map-v2-nav-explore', 'discovery-cards-and-back', 'kingdom-discovery'],
  'CC-05': ['map-v2-listing-sheet', 'event-location', 'routing', 'base-path', 'qa-geo'],
  'CC-06': [
    'keyboard-focus',
    'map-v2-sheet-devices',
    'map-v2-sheet-touch',
    'qa-explore-occlusion',
  ],
  'CC-07': [
    'guest-actions',
    'contributor-approval',
    'contributor-intake-landing',
    'listing-claim',
    'dashboard-owner-rows',
  ],
  'CC-08': [],
  'CC-X01': ['qa-experience'],
  'CC-X02': ['routing', 'map-v2-nav-explore', 'explore-surface', 'qa-experience'],
  'CC-T02': ['cold-entry', 'base-path'],
  'CC-P01': ['qa-experience'],
  'CC-P02': ['guest-actions', 'contributor-intake-landing', 'qa-experience', 'qa-needs'],
};
const mappedFiles = new Set(
  Object.values(scenarioSpecs).flatMap((specs) => specs.map((spec) => spec + '.spec.ts')),
);

const coldEntryProfile = 'Slow 4G, CPU 4x, 412x915';

function timingPair(value) {
  if (
    !['firstPaintMs', 'guestMs'].every((key) => Number.isSafeInteger(value?.[key]) && value[key] > 0)
  ) {
    throw new Error('Invalid timing pair');
  }
  return { firstPaintMs: value.firstPaintMs, guestMs: value.guestMs };
}

function collectColdEntry(test) {
  return (test.results ?? []).map((result) => {
    const allowedOutcomes = ['passed', 'failed', 'timedOut', 'skipped', 'interrupted'];
    const attempt = {
      retry: Number.isSafeInteger(result.retry) && result.retry >= 0 ? result.retry : null,
      outcome: allowedOutcomes.includes(result.status) ? result.status : 'unknown',
    };
    const attachment = result.attachments?.find((item) => item.name === 'cc-guest-visible.json');
    if (!attachment) return { ...attempt, evidenceHealth: 'missing' };
    try {
      const data = JSON.parse(Buffer.from(attachment.body, 'base64').toString('utf8'));
      const { enforced } = data;
      if (
        data.profile !== coldEntryProfile ||
        typeof enforced?.firstPaintMs !== 'boolean' ||
        typeof enforced?.guestMs !== 'boolean'
      ) {
        throw new Error('Unexpected timing profile');
      }
      return {
        ...attempt,
        evidenceHealth: 'valid',
        profile: coldEntryProfile,
        cold: timingPair(data.cold),
        warm: timingPair(data.warm),
        budget: timingPair(data.budget),
        enforced: { firstPaintMs: enforced.firstPaintMs, guestMs: enforced.guestMs },
      };
    } catch {
      return { ...attempt, evidenceHealth: 'invalid' };
    }
  });
}

function collectMappedSpecs(suites) {
  const files = {};
  const coldEntry = [];
  function collect(suite, inheritedFile) {
    const file = suite.file ?? inheritedFile;
    for (const spec of suite.specs ?? []) {
      const specFile = spec.file ?? file;
      const name = typeof specFile === 'string' ? specFile.replace(/^e2e[\\/]/, '') : '';
      if (!mappedFiles.has(name)) continue;
      const counts = (files[name] ??= { expected: 0, unexpected: 0, flaky: 0, skipped: 0 });
      for (const test of spec.tests) {
        if (!countFields.includes(test.status)) throw new Error('Invalid Playwright test outcome');
        counts[test.status] += 1;
        if (name === 'cold-entry.spec.ts') coldEntry.push(...collectColdEntry(test));
      }
    }
    for (const child of suite.suites ?? []) collect(child, file);
  }
  for (const suite of suites) collect(suite);
  return { mappedSpecs: files, ...(coldEntry.length ? { coldEntry } : {}) };
}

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
      ...collectMappedSpecs(suites),
    };
  } catch (error) {
    return { mode, outcome, evidenceHealth: error.code === 'ENOENT' ? 'missing' : 'invalid' };
  }
}

const env = process.env;
const evidence = {
  schemaVersion: 3,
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
  scenarioSpecs,
  suites: [
    readSuite('root', env.RUNNER_TEMP, env.CONNECT_ROOT_OUTCOME),
    readSuite('prefix', env.RUNNER_TEMP, env.CONNECT_PREFIX_OUTCOME),
  ],
};
const json = JSON.stringify(evidence, null, 2);
writeFileSync(join(env.RUNNER_TEMP, 'connect-qa-summary.json'), json + '\n');
console.log('CONNECT_QA_EVIDENCE ' + JSON.stringify(evidence));
appendFileSync(env.GITHUB_STEP_SUMMARY, '## Connect QA evidence\n\n```json\n' + json + '\n```\n');
