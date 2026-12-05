import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./connect-qa-evidence.mjs', import.meta.url));
const stats = {
  expected: 1,
  unexpected: 0,
  flaky: 0,
  skipped: 0,
  startTime: '2026-11-28T00:00:00Z',
  duration: 20,
};
const report = (overrides = {}, errors = []) =>
  JSON.stringify({ suites: [{}], errors, stats: { ...stats, ...overrides } });

function run(t, { root, prefix, rootOutcome, prefixOutcome, pullRequest = true }) {
  const dir = mkdtempSync(join(tmpdir(), 'connect-qa-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  if (root !== undefined) writeFileSync(join(dir, 'connect-root.json'), root);
  if (prefix !== undefined) writeFileSync(join(dir, 'connect-prefix.json'), prefix);
  const stepSummary = join(dir, 'step.md');
  const stdout = execFileSync(process.execPath, [script], {
    encoding: 'utf8',
    env: {
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: stepSummary,
      GITHUB_RUN_ID: '123',
      GITHUB_RUN_ATTEMPT: '2',
      GITHUB_SHA: pullRequest ? 'merge-sha' : 'main-sha',
      GITHUB_REF: pullRequest ? 'refs/pull/406/merge' : 'refs/heads/main',
      GITHUB_EVENT_NAME: pullRequest ? 'pull_request' : 'schedule',
      CONNECT_PR_HEAD_SHA: pullRequest ? 'head-sha' : '',
      CONNECT_PR_BASE_SHA: pullRequest ? 'base-sha' : '',
      CONNECT_ROOT_OUTCOME: rootOutcome,
      CONNECT_PREFIX_OUTCOME: prefixOutcome,
    },
  });
  const artifact = JSON.parse(readFileSync(join(dir, 'connect-qa-summary.json'), 'utf8'));
  assert.deepEqual(JSON.parse(stdout.trim().slice('CONNECT_QA_EVIDENCE '.length)), artifact);
  assert.match(readFileSync(stepSummary, 'utf8'), /Connect QA evidence/);
  return artifact;
}

test('keeps a failed root and successful prefix distinct and identifies the tested PR merge revision', (t) => {
  const evidence = run(t, {
    root: report({ expected: 0, unexpected: 1 }),
    prefix: report(),
    rootOutcome: 'failure',
    prefixOutcome: 'success',
  });
  assert.deepEqual(
    evidence.suites.map((suite) => [suite.outcome, suite.evidenceHealth, suite.unexpected]),
    [
      ['failure', 'valid', 1],
      ['success', 'valid', 0],
    ],
  );
  assert.equal(evidence.runId, '123');
  assert.equal(evidence.attempt, '2');
  assert.equal(evidence.revision, 'merge-sha');
  assert.equal(evidence.revisionKind, 'pull_request_merge');
  assert.equal(evidence.pullRequestHead, 'head-sha');
  assert.equal(evidence.pullRequestBase, 'base-sha');
  assert.equal(evidence.environment, 'local-mocked-chromium');
});

test('missing and malformed reports carry no counts, including for skipped and cancelled steps', (t) => {
  const evidence = run(t, {
    prefix: '{broken',
    rootOutcome: 'skipped',
    prefixOutcome: 'cancelled',
    pullRequest: false,
  });
  assert.deepEqual(evidence.suites, [
    { mode: 'root', outcome: 'skipped', evidenceHealth: 'missing' },
    { mode: 'prefix', outcome: 'cancelled', evidenceHealth: 'invalid' },
  ]);
  assert.equal(evidence.revision, 'main-sha');
  assert.equal(evidence.revisionKind, 'ref_commit');
  assert.equal(evidence.pullRequestHead, undefined);
});

test('rejects incomplete stats and excludes runner error details from compact evidence', (t) => {
  const evidence = run(t, {
    root: '{"stats":{}}',
    prefix: report({}, [{ message: 'private synthetic fixture' }]),
    rootOutcome: 'success',
    prefixOutcome: 'failure',
  });
  assert.equal(evidence.suites[0].evidenceHealth, 'invalid');
  assert.equal(evidence.suites[0].unexpected, undefined);
  assert.equal(evidence.suites[1].evidenceHealth, 'incomplete');
  assert.equal(evidence.suites[1].runnerErrorCount, 1);
  assert.doesNotMatch(JSON.stringify(evidence), /private synthetic fixture/);
});

test('marks zero executed tests and interrupted outcomes incomplete', (t) => {
  const evidence = run(t, {
    root: report({ expected: 0, skipped: 4 }),
    prefix: report(),
    rootOutcome: 'failure',
    prefixOutcome: 'cancelled',
  });
  assert.deepEqual(
    evidence.suites.map((suite) => suite.evidenceHealth),
    ['incomplete', 'incomplete'],
  );
});

test('links known scenario specs to final outcomes without exporting report details', (t) => {
  const root = JSON.parse(report({ expected: 1, flaky: 1, skipped: 1 }));
  root.suites = [
    {
      file: 'e2e/qa-experience.spec.ts',
      suites: [
        {
          specs: [
            {
              title: 'private title',
              tests: [
                { status: 'expected' },
                { status: 'flaky', results: [{ error: 'private error' }] },
                { status: 'skipped' },
              ],
            },
          ],
        },
      ],
    },
    { file: 'private-file.spec.ts', specs: [{ tests: [{ status: 'expected' }] }] },
  ];
  const evidence = run(t, {
    root: JSON.stringify(root),
    prefix: report(),
    rootOutcome: 'success',
    prefixOutcome: 'success',
  });
  assert.equal(evidence.schemaVersion, 3);
  assert.deepEqual(evidence.scenarioSpecs['CC-X01'], ['qa-experience']);
  assert.deepEqual(evidence.scenarioSpecs['CC-08'], []);
  assert.deepEqual(evidence.suites[0].mappedSpecs, {
    'qa-experience.spec.ts': { expected: 1, unexpected: 0, flaky: 1, skipped: 1 },
  });
  assert.deepEqual(evidence.suites[1].mappedSpecs, {});
  assert.doesNotMatch(JSON.stringify(evidence), /private/);
});

test('preserves cold-entry retries and only publishes validated timing fields', (t) => {
  const sample = {
    profile: 'Slow 4G, CPU 4x, 412x915',
    cold: { firstPaintMs: 600, guestMs: 2600, note: 'private' },
    warm: { firstPaintMs: 580, guestMs: 2500 },
    budget: { firstPaintMs: 1500, guestMs: 3000 },
    enforced: { firstPaintMs: true, guestMs: true },
    note: 'private',
  };
  const attachment = {
    name: 'cc-guest-visible.json',
    body: Buffer.from(JSON.stringify(sample)).toString('base64'),
  };
  const root = JSON.parse(report({ expected: 0, flaky: 1 }));
  root.suites = [
    {
      file: 'cold-entry.spec.ts',
      specs: [
        {
          tests: [
            {
              status: 'flaky',
              results: [
                { retry: 0, status: 'failed', attachments: [] },
                { retry: 1, status: 'passed', attachments: [attachment] },
              ],
            },
          ],
        },
      ],
    },
  ];
  const evidence = run(t, {
    root: JSON.stringify(root),
    prefix: report(),
    rootOutcome: 'success',
    prefixOutcome: 'success',
  });
  const [failed, passed] = evidence.suites[0].coldEntry;
  assert.deepEqual(failed, { retry: 0, outcome: 'failed', evidenceHealth: 'missing' });
  assert.equal(passed.evidenceHealth, 'valid');
  assert.deepEqual(passed.cold, { firstPaintMs: 600, guestMs: 2600 });
  assert.doesNotMatch(JSON.stringify(evidence), /private/);
});
