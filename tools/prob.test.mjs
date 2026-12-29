import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ProbCore = createRequire(import.meta.url)('../prob-core.js');

test('theoretical probability distributions sum strictly to 1.0 across all 4 experiment families', () => {
  for (const [kind, param] of [['coins', 14], ['dice', 5], ['galton', 12], ['normal', 21]]) {
    const v = ProbCore.validateExperimentSpec(kind, param);
    assert.equal(v.ok, true);
    const st = ProbCore.createExperimentState(v.spec);
    const sumProb = st.bins.reduce((acc, b) => acc + b.prob, 0);
    assert.ok(Math.abs(sumProb - 1) < 1e-6, `${kind} PMF/CDF bin sum ${sumProb} must equal 1`);
  }
});

test('runTrials converges Welford empirical mean and SD toward theoretical mu and sigma (LLN)', () => {
  const next = ProbCore.createCryptoPrng();

  const stDice = ProbCore.createExperimentState({ kind: 'dice', param: 3 });
  ProbCore.runTrials(stDice, 20000, next);
  const sumDice = ProbCore.summarizeState(stDice);
  assert.equal(sumDice.trials, 20000);
  assert.ok(Math.abs(sumDice.empMean - 10.5) < 0.12, `3d6 mean ${sumDice.empMean} close to 10.5`);
  assert.ok(Math.abs(sumDice.empSd - sumDice.theoSd) < 0.12);
  assert.ok(sumDice.maxAbsDiff < 0.025);

  const stNorm = ProbCore.createExperimentState({ kind: 'normal', param: 21 });
  ProbCore.runTrials(stNorm, 20000, next);
  const sumNorm = ProbCore.summarizeState(stNorm);
  assert.ok(Math.abs(sumNorm.empMean) < 0.05, `N(0,1) mean ${sumNorm.empMean} close to 0`);
  assert.ok(Math.abs(sumNorm.empSd - 1) < 0.05, `N(0,1) SD ${sumNorm.empSd} close to 1`);
});

test('Galton path records R+1 monotonic step coordinates and formatLabCsv guards spreadsheet formulas (R190)', () => {
  const next = ProbCore.createCryptoPrng();
  const st = ProbCore.createExperimentState({ kind: 'galton', param: 10 });
  ProbCore.runTrials(st, 5, next);
  assert.equal(st.lastGaltonPath.length, 11);
  assert.equal(st.lastGaltonPath[0], 0);
  for (let i = 1; i < st.lastGaltonPath.length; i++) {
    const step = st.lastGaltonPath[i] - st.lastGaltonPath[i - 1];
    assert.ok(step === 0 || step === 1);
  }

  const csv = ProbCore.formatLabCsv(st, { colBin: '=Bin' });
  assert.ok(csv.startsWith("\uFEFF'=Bin,Count,"));
});

test('summarizeState and formatLabPlainText/Csv honestly report null/empty at n=0 and n=1 (PROB-02)', () => {
  const st = ProbCore.createExperimentState({ kind: 'dice', param: 3 });
  const s0 = ProbCore.summarizeState(st);
  assert.equal(s0.empMean, null);
  assert.equal(s0.empSd, null);
  assert.equal(s0.maxAbsDiff, null);
  const txt0 = ProbCore.formatLabPlainText(st);
  assert.ok(txt0.includes('Mean: — (Theory: 10.5000)'));
  assert.ok(txt0.includes('Max |ΔP|: —'));
  const csv0 = ProbCore.formatLabCsv(st);
  assert.ok(csv0.includes('\r\n3,0,,'));

  ProbCore.runTrials(st, 1, ProbCore.createCryptoPrng());
  const s1 = ProbCore.summarizeState(st);
  assert.notEqual(s1.empMean, null);
  assert.equal(s1.empSd, null, 'SD requires n > 1');
});
