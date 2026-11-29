import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

/**
 * Accessibility sampling for the QA journey (PR 411 advisory, check A). Each call runs one axe-core scan of the page as
 * it is, tagged WCAG 2.0 and 2.1 A/AA, and returns a compact record. The scan is ADVISORY: violations are recorded, never
 * asserted, and never suppressed. A scan that could not run is recorded as `status: "error"` with `violations: null`, so it
 * can never be read as "zero violations".
 */
export const A11Y_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] as const;

/**
 * Rules that FAIL the journey, after they were fixed (founder, 2026-11-29): the four the first scans found. Every other
 * rule stays advisory. A scan that could not run cannot vouch for them, so it fails the guard too.
 */
export const GUARDED_RULES = ["aria-allowed-attr", "aria-required-children", "color-contrast", "label-content-name-mismatch"] as const;

/**
 * Findings the founder has accepted on purpose. They are still RECORDED in accessibility.json like any other violation
 * (never suppressed); they only do not fail the guard. Each names one exact rule and target, and why.
 */
export const GUARD_EXCEPTIONS: readonly { rule: string; target: string; why: string }[] = [
  {
    rule: "color-contrast",
    target: ".cn-rail-word > small",
    why: "founder, 2026-11-29: the rail's CONNECT word keeps the crown's vivid gold, uniform with the logo (1.61:1)",
  },
];

/** One line per guarded problem ("<state>: <rule> on <targets>"), or one per scan that could not run; empty when clean. */
export function guardProblems(scans: A11yScan[]): string[] {
  const guarded = new Set<string>(GUARDED_RULES);
  const accepted = (rule: string, target: string) => GUARD_EXCEPTIONS.some((x) => x.rule === rule && x.target === target);
  return scans.flatMap((s) => {
    if (s.status !== "ok") return [`${s.state}: the scan could not run (${s.error ?? "unknown error"})`];
    return (s.violations ?? []).flatMap((v) => {
      if (!guarded.has(v.rule)) return [];
      const left = v.targets.filter((t) => !accepted(v.rule, t));
      // more nodes than recorded targets: the unrecorded ones cannot be shown to be the accepted one, so they count
      const unseen = v.nodes - v.targets.length;
      if (!left.length && unseen <= 0) return [];
      return [`${s.state}: ${v.rule} on ${[...left, ...(unseen > 0 ? [`${unseen} more`] : [])].join(", ")}`];
    });
  });
}

/** How many targets each rule keeps (the node count is always the full one). */
const MAX_TARGETS = 5;

type RuleRecord = { rule: string; impact: string | null; nodes: number; targets: string[] };
export type A11yScan = {
  state: string;
  status: "ok" | "error";
  ms: number;
  violations: RuleRecord[] | null;
  /** axe's "incomplete": rules it could not decide, which need a person to review */
  needsReview: { rules: number; nodes: number } | null;
  error?: string;
};

const target = (t: unknown): string => (Array.isArray(t) ? t.map(target).join(" >> ") : String(t));

export async function scanA11y(page: Page, state: string): Promise<{ scan: A11yScan; engine: string | null }> {
  const started = performance.now();
  try {
    const r = await new AxeBuilder({ page }).withTags([...A11Y_TAGS]).analyze();
    return {
      engine: r.testEngine?.version ?? null,
      scan: {
        state,
        status: "ok",
        ms: Math.round(performance.now() - started),
        violations: r.violations.map((v) => ({
          rule: v.id,
          impact: v.impact ?? null,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, MAX_TARGETS).map((n) => target(n.target)),
        })),
        needsReview: { rules: r.incomplete.length, nodes: r.incomplete.reduce((n, v) => n + v.nodes.length, 0) },
      },
    };
  } catch (e) {
    return {
      engine: null,
      scan: {
        state,
        status: "error",
        ms: Math.round(performance.now() - started),
        violations: null,
        needsReview: null,
        error: (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 300),
      },
    };
  }
}

/** The versioned artifact (accessibility.json) for one profile, and the short form the journey summary carries. */
export function a11yReport(scenarioId: string, engine: string | null, scans: A11yScan[]) {
  const ok = scans.filter((s) => s.status === "ok");
  const byImpact: Record<string, number> = {};
  for (const s of ok) for (const v of s.violations ?? []) byImpact[v.impact ?? "unknown"] = (byImpact[v.impact ?? "unknown"] ?? 0) + v.nodes;
  const complete = scans.length > 0 && ok.length === scans.length;
  const totals = {
    scans: scans.length,
    failedScans: scans.length - ok.length,
    // null, not 0, when any scan failed: a partial count is not a clean result
    violationNodes: complete ? ok.reduce((n, s) => n + (s.violations ?? []).reduce((m, v) => m + v.nodes, 0), 0) : null,
    byImpact: complete ? byImpact : null,
    needsReviewNodes: complete ? ok.reduce((n, s) => n + (s.needsReview?.nodes ?? 0), 0) : null,
    ms: scans.reduce((n, s) => n + s.ms, 0),
  };
  return {
    report: {
      schemaVersion: 1,
      scenarioId,
      advisory: true,
      tool: { name: "axe-core", version: engine },
      tags: [...A11Y_TAGS],
      // the exceptions to `advisory`: these fail the journey (support/a11y.ts GUARDED_RULES)
      guardedRules: [...GUARDED_RULES],
      acceptedExceptions: GUARD_EXCEPTIONS,
      guardProblems: guardProblems(scans),
      complete,
      totals,
      scans,
    },
    summary: { complete, ...totals },
  };
}
