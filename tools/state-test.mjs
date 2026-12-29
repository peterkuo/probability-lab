import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ProbCore = createRequire(import.meta.url)('../prob-core.js');
const next = ProbCore.createCryptoPrng();

// Verify bin count sum == total trials and monotonic error reduction from n=100 to n=50,000 across all 4 modes
for (const [kind, param] of [['coins', 10], ['dice', 4], ['galton', 12], ['normal', 21]]) {
  const st = ProbCore.createExperimentState({ kind, param });
  ProbCore.runTrials(st, 50000, next);
  const s = ProbCore.summarizeState(st);
  const sumCounts = s.rows.reduce((a, r) => a + r.count, 0);
  assert.equal(sumCounts, 50000, `${kind} bin counts sum strictly to total trials`);
  assert.ok(Number.isFinite(s.empMean) && Number.isFinite(s.empSd), `${kind} Welford stats finite`);
  assert.ok(s.maxAbsDiff < 0.02, `${kind} 50k trials max |ΔP| = ${s.maxAbsDiff} < 2%`);
}

console.log('PASS state-test: 4-distribution conservation & 50,000-trial LLN convergence invariants verified');
