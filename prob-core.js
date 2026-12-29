'use strict';

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ProbCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const MAX_TOTAL_TRIALS = 10000000; // 10M safety cap
  const NORMAL_RANGE = 3.5;

  const EXP_BOUNDS = {
    coins: { min: 1, max: 20, def: 10 },
    dice: { min: 1, max: 8, def: 3 },
    galton: { min: 4, max: 16, def: 12 },
    normal: { min: 9, max: 35, def: 21 }
  };

  function createCryptoPrng(cryptoObj) {
    const c = cryptoObj || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!c || typeof c.getRandomValues !== 'function') {
      const err = new Error('Web Crypto API unavailable');
      err.code = 'ERR_NO_WEB_CRYPTO';
      throw err;
    }
    const buf = new Uint32Array(1024);
    let idx = buf.length;
    return function nextUint32() {
      if (idx >= buf.length) {
        c.getRandomValues(buf);
        idx = 0;
      }
      return buf[idx++] >>> 0;
    };
  }

  function randomIntBelow(maxExclusive, nextU32) {
    const m = Math.floor(maxExclusive);
    if (!(m > 1)) return 0;
    const limit = Math.floor(0x100000000 / m) * m;
    let r = nextU32() >>> 0;
    while (r >= limit) {
      r = nextU32() >>> 0;
    }
    return r % m;
  }

  // 53-bit uniform double in (0, 1] strictly > 0 for Box-Muller log safety
  function nextUniformOpen0Closed1(nextU32) {
    while (true) {
      const hi = nextU32() >>> 5; // 27 bits
      const lo = nextU32() >>> 6; // 26 bits
      const num = hi * 67108864 + lo; // [0, 2^53 - 1]
      const u = (num + 1) / 9007199254740992; // (0, 1]
      if (u > 0 && u <= 1) return u;
    }
  }

  function normalizeDigits(raw) {
    return String(raw ?? '')
      .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/[\u0660-\u0669]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x0660 + 48))
      .replace(/[\u06F0-\u06F9]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x06F0 + 48))
      .replace(/[\u0966-\u096F]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x0966 + 48))
      .replace(/[\u09E6-\u09EF]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x09E6 + 48))
      .trim();
  }

  function validateExperimentSpec(kindRaw, paramRaw) {
    const kind = Object.prototype.hasOwnProperty.call(EXP_BOUNDS, kindRaw) ? kindRaw : 'coins';
    const bounds = EXP_BOUNDS[kind];
    const s = normalizeDigits(paramRaw);
    if (!/^\d+$/.test(s)) {
      return { ok: false, code: 'ERR_PARAM_RANGE', min: bounds.min, max: bounds.max };
    }
    const param = Number(s);
    if (param < bounds.min || param > bounds.max) {
      return { ok: false, code: 'ERR_PARAM_RANGE', min: bounds.min, max: bounds.max };
    }
    return { ok: true, spec: { kind, param } };
  }

  function binomialPmf(n) {
    const row = new Float64Array(n + 1);
    row[0] = 1;
    for (let i = 1; i <= n; i++) {
      for (let j = i; j >= 1; j--) {
        row[j] = row[j] + row[j - 1];
      }
    }
    const scale = Math.pow(0.5, n);
    const out = [];
    for (let k = 0; k <= n; k++) {
      out.push({
        label: String(k),
        value: k,
        prob: row[k] * scale
      });
    }
    return {
      bins: out,
      theoMean: n * 0.5,
      theoSd: Math.sqrt(n * 0.25)
    };
  }

  function diceSumPmf(kDice) {
    let dist = new Float64Array([1]);
    for (let d = 0; d < kDice; d++) {
      const next = new Float64Array(dist.length + 5);
      for (let i = 0; i < dist.length; i++) {
        const p = dist[i] / 6;
        for (let face = 0; face < 6; face++) {
          next[i + face] += p;
        }
      }
      dist = next;
    }
    const out = [];
    for (let i = 0; i < dist.length; i++) {
      const sumVal = kDice + i;
      out.push({
        label: String(sumVal),
        value: sumVal,
        prob: dist[i]
      });
    }
    return {
      bins: out,
      theoMean: 3.5 * kDice,
      theoSd: Math.sqrt((35 / 12) * kDice)
    };
  }

  // Abramowitz & Stegun 7.1.26 high-precision normal CDF (max error < 1.5e-7)
  function stdNormalCdf(x) {
    const sign = x < 0 ? -1 : 1;
    const z = Math.abs(x) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * z);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
    return 0.5 * (1 + sign * y);
  }

  function normalBinsModel(binCount) {
    const width = (2 * NORMAL_RANGE) / binCount;
    const out = [];
    for (let i = 0; i < binCount; i++) {
      const lo = -NORMAL_RANGE + i * width;
      const hi = -NORMAL_RANGE + (i + 1) * width;
      const rawCenter = (lo + hi) / 2;
      const center = Math.abs(rawCenter) < 1e-9 ? 0 : rawCenter;
      const cdfLo = i === 0 ? 0 : stdNormalCdf(lo);
      const cdfHi = i === binCount - 1 ? 1 : stdNormalCdf(hi);
      const label = i === 0
        ? `≤${hi.toFixed(1)}`
        : i === binCount - 1
          ? `>${lo.toFixed(1)}`
          : center.toFixed(2);
      out.push({
        label,
        lo,
        hi,
        value: center,
        prob: Math.max(0, cdfHi - cdfLo)
      });
    }
    return {
      bins: out,
      binWidth: width,
      theoMean: 0,
      theoSd: 1
    };
  }

  function createExperimentState(spec) {
    let model;
    if (spec.kind === 'coins' || spec.kind === 'galton') {
      model = binomialPmf(spec.param);
    } else if (spec.kind === 'dice') {
      model = diceSumPmf(spec.param);
    } else {
      model = normalBinsModel(spec.param);
    }

    return {
      kind: spec.kind,
      param: spec.param,
      bins: model.bins.map(b => ({ ...b, count: 0 })),
      binWidth: model.binWidth || 1,
      theoMean: model.theoMean,
      theoSd: model.theoSd,
      trials: 0,
      empMean: 0,
      m2: 0,
      lastSample: null,
      lastGaltonPath: null
    };
  }

  function pushWelford(state, x) {
    state.trials += 1;
    const delta = x - state.empMean;
    state.empMean += delta / state.trials;
    const delta2 = x - state.empMean;
    state.m2 += delta * delta2;
    state.lastSample = x;
  }

  function runTrials(state, batchSize, nextU32) {
    const add = Math.max(0, Math.min(batchSize, MAX_TOTAL_TRIALS - state.trials));
    if (add <= 0) return state;

    if (state.kind === 'coins') {
      const n = state.param;
      let bitPool = 0;
      let bitsLeft = 0;
      for (let t = 0; t < add; t++) {
        let heads = 0;
        for (let i = 0; i < n; i++) {
          if (bitsLeft === 0) {
            bitPool = nextU32();
            bitsLeft = 32;
          }
          heads += bitPool & 1;
          bitPool >>>= 1;
          bitsLeft -= 1;
        }
        state.bins[heads].count += 1;
        pushWelford(state, heads);
      }
    } else if (state.kind === 'galton') {
      const r = state.param;
      let bitPool = 0;
      let bitsLeft = 0;
      for (let t = 0; t < add; t++) {
        let rights = 0;
        const recordPath = t === add - 1;
        const path = recordPath ? [0] : null;
        for (let i = 0; i < r; i++) {
          if (bitsLeft === 0) {
            bitPool = nextU32();
            bitsLeft = 32;
          }
          const step = bitPool & 1;
          rights += step;
          bitPool >>>= 1;
          bitsLeft -= 1;
          if (recordPath) path.push(rights);
        }
        state.bins[rights].count += 1;
        pushWelford(state, rights);
        if (recordPath) state.lastGaltonPath = path;
      }
    } else if (state.kind === 'dice') {
      const k = state.param;
      for (let t = 0; t < add; t++) {
        let sum = 0;
        for (let i = 0; i < k; i++) {
          sum += randomIntBelow(6, nextU32) + 1;
        }
        state.bins[sum - k].count += 1;
        pushWelford(state, sum);
      }
    } else {
      // Box-Muller generating pairs of independent N(0, 1) variates
      const bCount = state.bins.length;
      const w = state.binWidth;
      let spare = null;
      for (let t = 0; t < add; t++) {
        let z;
        if (spare !== null) {
          z = spare;
          spare = null;
        } else {
          const u1 = nextUniformOpen0Closed1(nextU32);
          const u2 = nextUniformOpen0Closed1(nextU32);
          const mag = Math.sqrt(-2 * Math.log(u1));
          const angle = 2 * Math.PI * u2;
          z = mag * Math.cos(angle);
          spare = mag * Math.sin(angle);
        }
        let bIdx = Math.floor((z + NORMAL_RANGE) / w);
        if (bIdx < 0) bIdx = 0;
        else if (bIdx >= bCount) bIdx = bCount - 1;
        state.bins[bIdx].count += 1;
        pushWelford(state, z);
      }
    }

    return state;
  }

  function summarizeState(state) {
    const n = state.trials;
    const hasTrials = n > 0;
    const empMean = hasTrials ? state.empMean : null;
    const empSd = n > 1 ? Math.sqrt(state.m2 / n) : null; // Population SD matching theoretical distribution sigma
    let maxAbsDiff = hasTrials ? 0 : null;
    const rows = state.bins.map(b => {
      const empProb = hasTrials ? b.count / n : null;
      const diff = hasTrials ? empProb - b.prob : null;
      if (hasTrials) {
        const absD = Math.abs(diff);
        if (absD > maxAbsDiff) maxAbsDiff = absD;
      }
      return {
        label: b.label,
        count: b.count,
        empProb,
        theoProb: b.prob,
        diff
      };
    });

    return {
      trials: n,
      empMean,
      theoMean: state.theoMean,
      empSd,
      theoSd: state.theoSd,
      maxAbsDiff,
      rows
    };
  }

  function csvSafeCell(val) {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function formatLabPlainText(state, labels = {}) {
    const s = summarizeState(state);
    const lines = [
      `${labels.expName || state.kind} (n = ${s.trials})`,
      `Mean: ${s.empMean !== null ? s.empMean.toFixed(4) : '—'} (Theory: ${s.theoMean.toFixed(4)})`,
      `SD:   ${s.empSd !== null ? s.empSd.toFixed(4) : '—'} (Theory: ${s.theoSd.toFixed(4)})`,
      `Max |ΔP|: ${s.maxAbsDiff !== null ? `${(s.maxAbsDiff * 100).toFixed(2)}%` : '—'}`,
      '---',
      [labels.colBin || 'Bin', labels.colCount || 'Count', labels.colEmp || 'Empirical%', labels.colTheo || 'Theory%'].join('\t')
    ];
    for (const r of s.rows) {
      lines.push([
        r.label,
        String(r.count),
        r.empProb !== null ? `${(r.empProb * 100).toFixed(2)}%` : '—',
        `${(r.theoProb * 100).toFixed(2)}%`
      ].join('\t'));
    }
    return lines.join('\n');
  }

  function formatLabCsv(state, labels = {}) {
    const s = summarizeState(state);
    const head = [
      labels.colBin || 'Bin',
      labels.colCount || 'Count',
      labels.colEmp || 'EmpiricalProb',
      labels.colTheo || 'TheoreticalProb',
      labels.colDiff || 'DeltaProb'
    ];
    const lines = [head.map(csvSafeCell).join(',')];
    for (const r of s.rows) {
      lines.push([
        r.label,
        String(r.count),
        r.empProb !== null ? r.empProb.toFixed(6) : '',
        r.theoProb.toFixed(6),
        r.diff !== null ? r.diff.toFixed(6) : ''
      ].map(csvSafeCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  return {
    MAX_TOTAL_TRIALS,
    EXP_BOUNDS,
    createCryptoPrng,
    randomIntBelow,
    normalizeDigits,
    validateExperimentSpec,
    binomialPmf,
    diceSumPmf,
    stdNormalCdf,
    createExperimentState,
    runTrials,
    summarizeState,
    csvSafeCell,
    formatLabPlainText,
    formatLabCsv
  };
});
