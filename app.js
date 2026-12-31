'use strict';

(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const el = id => document.getElementById(id);
  const langStorageKey = 'probability-lab.language';
  const prefsStorageKey = 'probability-lab.prefs';

  const languageSelect = el('language');
  const helpDialog = el('helpDialog');
  const toast = el('toast');

  const expModeGroup = el('expModeGroup');
  const expBtns = [el('expCoinsBtn'), el('expDiceBtn'), el('expGaltonBtn'), el('expNormalBtn')];

  const statTrialsVal = el('statTrialsVal');
  const statMeanVal = el('statMeanVal');
  const statSdVal = el('statSdVal');
  const statMaxDiffVal = el('statMaxDiffVal');
  const chartBox = el('chartBox');
  const distSvg = el('distSvg');

  const manualCopyBox = el('manualCopyBox');
  const manualCopyArea = el('manualCopyArea');
  const validationMsg = el('validationMsg');

  const run1000Btn = el('run1000Btn');
  const run1Btn = el('run1Btn');
  const run100Btn = el('run100Btn');
  const run10000Btn = el('run10000Btn');
  const resetTrialsBtn = el('resetTrialsBtn');

  const settingsPanel = el('settingsPanel');
  const paramLabel = el('paramLabel');
  const paramDec = el('paramDec');
  const paramInc = el('paramInc');
  const paramInput = el('paramInput');
  const formulaNote = el('formulaNote');
  const binsTableBlock = el('binsTableBlock');
  const binsTbody = el('binsTbody');
  const copyStatsBtn = el('copyStatsBtn');
  const exportCsvBtn = el('exportCsvBtn');

  let toastTimer = 0;
  function showToast(message, durationMs = 1800) {
    if (!toast) return;
    clearTimeout(toastTimer);
    toast.textContent = String(message ?? '');
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, durationMs);
  }

  let choice = '';
  try { choice = matchLanguage(new URLSearchParams(location.search).get('lang')) || ''; } catch {}
  if (!choice) {
    try { choice = matchLanguage(localStorage.getItem(langStorageKey)) || ''; } catch {}
  }

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function T() {
    return messages[currentLang()] || messages.en;
  }

  function fmt(template, vars = {}) {
    return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  el('version').textContent = typeof RELEASE === 'string' ? RELEASE : 'v001';
  languageSelect.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) {
    languageSelect.add(new Option(text.name, code));
  }

  let sharedCryptoNext = null;
  function getCryptoNext() {
    if (!sharedCryptoNext) sharedCryptoNext = ProbCore.createCryptoPrng(globalThis.crypto);
    return sharedCryptoNext;
  }

  let currentKind = 'coins';
  const savedParams = {
    coins: '10',
    dice: '3',
    galton: '12',
    normal: '21'
  };

  let labState = null;
  let isValidState = true;
  let hasUserInteracted = false;

  globalThis.webAppCanReload = () => !hasUserInteracted;

  function expDisplayName(kind, t) {
    if (kind === 'dice') return t.expDice;
    if (kind === 'galton') return t.expGalton;
    if (kind === 'normal') return t.expNormal;
    return t.expCoins;
  }

  function syncParamLabel() {
    const t = T();
    if (currentKind === 'dice') paramLabel.textContent = t.paramDiceLabel;
    else if (currentKind === 'galton') paramLabel.textContent = t.paramGaltonLabel;
    else if (currentKind === 'normal') paramLabel.textContent = t.paramNormalLabel;
    else paramLabel.textContent = t.paramCoinsLabel;
  }

  function syncStepperButtons() {
    const bounds = ProbCore.EXP_BOUNDS[currentKind] || ProbCore.EXP_BOUNDS.coins;
    const norm = ProbCore.normalizeDigits(paramInput.value);
    const val = /^\d+$/.test(norm) ? Number(norm) : NaN;
    paramDec.disabled = Number.isInteger(val) && val <= bounds.min;
    paramInc.disabled = Number.isInteger(val) && val >= bounds.max;
  }

  function setKindUI(nextKind, preserveInput = false) {
    if (!preserveInput) {
      savedParams[currentKind] = paramInput.value;
    }
    currentKind = Object.prototype.hasOwnProperty.call(ProbCore.EXP_BOUNDS, nextKind) ? nextKind : 'coins';
    for (const btn of expBtns) {
      btn.setAttribute('aria-checked', btn.dataset.kind === currentKind ? 'true' : 'false');
    }
    if (!preserveInput) {
      paramInput.value = savedParams[currentKind];
    }
    syncParamLabel();
    syncStepperButtons();
  }

  function loadSafePrefs() {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          for (const k of ['coins', 'dice', 'galton', 'normal']) {
            if (p.savedParams && typeof p.savedParams[k] === 'string' && /^\d+$/.test(p.savedParams[k])) {
              savedParams[k] = p.savedParams[k];
            }
          }
          if (Object.prototype.hasOwnProperty.call(ProbCore.EXP_BOUNDS, p.kind)) {
            currentKind = p.kind;
          }
        }
      }
    } catch {}
    paramInput.value = savedParams[currentKind];
    setKindUI(currentKind, true);
  }

  function saveSafePrefs() {
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify({
        schemaVersion: 1,
        kind: currentKind,
        savedParams: { ...savedParams, [currentKind]: paramInput.value }
      }));
    } catch {}
  }

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function renderChart(summary) {
    distSvg.replaceChildren();
    if (!isValidState || !labState || !summary) {
      if (chartBox) chartBox.hidden = true;
      distSvg.setAttribute('hidden', '');
      return;
    }
    if (chartBox) chartBox.hidden = false;
    distSvg.removeAttribute('hidden');

    const isCompactLandscape = window.innerWidth >= 700 && window.innerHeight <= 500;
    const boxRect = chartBox ? chartBox.getBoundingClientRect() : null;
    const measuredW = boxRect && boxRect.width > 160 ? Math.round(boxRect.width - 20) : 580;
    const W = Math.max(260, Math.min(620, measuredW));
    const H = isCompactLandscape ? 100 : (W < 380 ? 204 : 246);
    distSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const isGalton = labState.kind === 'galton';
    const padL = W < 380 ? 38 : 44;
    const padR = 12;
    const bottomAxisReserve = isCompactLandscape ? 16 : 22;
    const plotTop = isGalton ? (isCompactLandscape ? 38 : Math.round(H * 0.38)) : (isCompactLandscape ? 10 : 16);
    const plotBottom = H - bottomAxisReserve;
    const plotW = W - padL - padR;
    const plotH = Math.max(28, plotBottom - plotTop);

    const rows = summary.rows;
    const binCount = rows.length;
    const slotW = plotW / Math.max(1, binCount);

    let maxProb = 0.05;
    for (const r of rows) {
      if (r.empProb !== null && r.empProb > maxProb) maxProb = r.empProb;
      if (r.theoProb > maxProb) maxProb = r.theoProb;
    }
    maxProb = Math.min(1, maxProb * 1.14);

    // Optional Galton peg pyramid & latest ball bounce trajectory in top zone
    if (isGalton) {
      const R = labState.param;
      const pegTop = isCompactLandscape ? 5 : 11;
      const pegBot = plotTop - (isCompactLandscape ? 5 : 10);
      const rowStepY = (pegBot - pegTop) / Math.max(1, R);
      const pegRadius = isCompactLandscape ? 1.3 : (R > 12 || W < 360 ? 1.7 : 2.2);

      for (let r = 0; r < R; r++) {
        const py = pegTop + r * rowStepY;
        for (let k = 0; k <= r; k++) {
          const virtualBin = k + (R - r) * 0.5;
          const px = padL + (virtualBin + 0.5) * slotW;
          distSvg.append(svgEl('circle', {
            cx: px.toFixed(1),
            cy: py.toFixed(1),
            r: pegRadius,
            fill: '#a6a193'
          }));
        }
      }

      if (Array.isArray(labState.lastGaltonPath) && labState.lastGaltonPath.length === R + 1) {
        const pts = [];
        for (let r = 0; r <= R; r++) {
          const k = labState.lastGaltonPath[r];
          const virtualBin = k + (R - r) * 0.5;
          const px = padL + (virtualBin + 0.5) * slotW;
          const py = r < R ? (pegTop + r * rowStepY) : (pegBot + (isCompactLandscape ? 2 : 5));
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
        }
        distSvg.append(svgEl('polyline', {
          points: pts.join(' '),
          fill: 'none',
          stroke: '#c58b2a',
          'stroke-width': isCompactLandscape ? '1.6' : '2',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }));
        const finalBin = labState.lastGaltonPath[R];
        const finalX = padL + (finalBin + 0.5) * slotW;
        distSvg.append(svgEl('circle', {
          cx: finalX.toFixed(1),
          cy: (pegBot + (isCompactLandscape ? 2 : 5)).toFixed(1),
          r: isCompactLandscape ? '2.5' : '3.5',
          fill: '#c58b2a'
        }));
      }
    }

    const tickFontSize = isCompactLandscape ? '10' : '10.8';
    const yTicks = isCompactLandscape ? [0, 1] : [0, 0.5, 1];
    for (const frac of yTicks) {
      const y = plotBottom - frac * plotH;
      distSvg.append(svgEl('line', {
        x1: padL,
        y1: y.toFixed(1),
        x2: W - padR,
        y2: y.toFixed(1),
        stroke: frac === 0 ? '#bdb8a8' : '#e3dfd3',
        'stroke-width': frac === 0 ? '1.3' : '1'
      }));
      const pctTxt = `${(maxProb * frac * 100).toFixed(maxProb * frac < 0.08 && frac > 0 ? 1 : 0)}%`;
      const lbl = svgEl('text', {
        x: padL - 5,
        y: (y + 3.5).toFixed(1),
        'text-anchor': 'end',
        fill: '#58615b',
        'font-size': tickFontSize
      });
      lbl.textContent = pctTxt;
      distSvg.append(lbl);
    }

    // Empirical bars
    const barGap = binCount > 22 || W < 360 ? 1.2 : 2.6;
    const barW = Math.max(2, slotW - barGap * 2);
    for (let i = 0; i < binCount; i++) {
      const r = rows[i];
      const empP = r.empProb || 0;
      const h = Math.max(0, (empP / maxProb) * plotH);
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = plotBottom - h;
      if (h > 0.4) {
        distSvg.append(svgEl('rect', {
          x: x.toFixed(1),
          y: y.toFixed(1),
          width: barW.toFixed(1),
          height: h.toFixed(1),
          rx: Math.min(3, barW / 3).toFixed(1),
          fill: '#2f4d43',
          opacity: '0.86'
        }));
      }
    }

    // Theoretical curve + dots
    const theoPts = [];
    for (let i = 0; i < binCount; i++) {
      const cx = padL + (i + 0.5) * slotW;
      const cy = plotBottom - (rows[i].theoProb / maxProb) * plotH;
      theoPts.push([cx, cy]);
    }

    if (theoPts.length > 1) {
      distSvg.append(svgEl('polyline', {
        points: theoPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
        fill: 'none',
        stroke: '#c58b2a',
        'stroke-width': isCompactLandscape ? '1.8' : '2.2',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round'
      }));
    }

    const dotR = isCompactLandscape ? '2.1' : (binCount > 25 || W < 350 ? '2.3' : '3.1');
    for (const [cx, cy] of theoPts) {
      distSvg.append(svgEl('circle', {
        cx: cx.toFixed(1),
        cy: cy.toFixed(1),
        r: dotR,
        fill: '#c58b2a',
        stroke: '#fffef9',
        'stroke-width': '1'
      }));
    }

    // X-axis tick labels (adaptive stride based on actual pixel slot width so labels never crowd or shrink)
    const minPxPerLabel = labState.kind === 'normal' ? 38 : 22;
    const stride = Math.max(1, Math.ceil(minPxPerLabel / Math.max(1, slotW)));
    for (let i = 0; i < binCount; i++) {
      if (i % stride !== 0 && i !== binCount - 1) continue;
      if (i === binCount - 1 && stride > 1 && ((binCount - 1) % stride) * slotW < minPxPerLabel * 0.65) continue;
      const cx = padL + (i + 0.5) * slotW;
      const tNode = svgEl('text', {
        x: cx.toFixed(1),
        y: (plotBottom + (isCompactLandscape ? 12.5 : 15.5)).toFixed(1),
        'text-anchor': 'middle',
        fill: '#58615b',
        'font-size': tickFontSize
      });
      tNode.textContent = rows[i].label;
      distSvg.append(tNode);
    }
  }

  function formatFormulaText() {
    if (!labState) return '—';
    const p = labState.param;
    const mu = labState.theoMean.toFixed(2);
    const sd = labState.theoSd.toFixed(3);
    if (labState.kind === 'coins') return `Binomial(N = ${p}, p = 0.5) · μ = ${mu} · σ = ${sd}`;
    if (labState.kind === 'galton') return `Galton(R = ${p} rows, p = 0.5) · μ = ${mu} · σ = ${sd}`;
    if (labState.kind === 'dice') return `Sum(${p}d6, range ${p}..${6 * p}) · μ = ${mu} · σ = ${sd}`;
    return `Box–Muller N(0, 1) (${p} bins, [-3.5, +3.5]) · μ = 0.00 · σ = 1.000`;
  }

  function renderAll() {
    const t = T();
    binsTbody.replaceChildren();

    if (!isValidState || !labState) {
      statTrialsVal.textContent = '—';
      statMeanVal.textContent = '—';
      statSdVal.textContent = '—';
      statMaxDiffVal.textContent = '—';
      formulaNote.textContent = '—';
      if (binsTableBlock) binsTableBlock.hidden = true;
      renderChart(null);
      for (const b of [run1000Btn, run1Btn, run100Btn, run10000Btn, resetTrialsBtn, copyStatsBtn, exportCsvBtn]) {
        b.disabled = true;
      }
      return;
    }

    if (binsTableBlock) binsTableBlock.hidden = false;
    const summary = ProbCore.summarizeState(labState);
    const hasTrials = summary.trials > 0;
    const atCap = summary.trials >= ProbCore.MAX_TOTAL_TRIALS;

    run1000Btn.disabled = atCap;
    run1Btn.disabled = atCap;
    run100Btn.disabled = atCap;
    run10000Btn.disabled = atCap;
    resetTrialsBtn.disabled = !hasTrials;
    copyStatsBtn.disabled = !hasTrials;
    exportCsvBtn.disabled = !hasTrials;

    statTrialsVal.textContent = summary.trials.toLocaleString('en-US');
    statMeanVal.textContent = hasTrials
      ? `${summary.empMean.toFixed(2)} / ${summary.theoMean.toFixed(2)}`
      : `— / ${summary.theoMean.toFixed(2)}`;
    statSdVal.textContent = summary.trials > 1
      ? `${summary.empSd.toFixed(2)} / ${summary.theoSd.toFixed(2)}`
      : `— / ${summary.theoSd.toFixed(2)}`;
    statMaxDiffVal.textContent = hasTrials
      ? `${(summary.maxAbsDiff * 100).toFixed(2)}%`
      : '—';

    formulaNote.textContent = formatFormulaText();
    renderChart(summary);

    const frag = document.createDocumentFragment();
    for (const r of summary.rows) {
      const tr = document.createElement('tr');
      const tdBin = document.createElement('td');
      tdBin.dir = 'ltr';
      tdBin.textContent = r.label;

      const tdCnt = document.createElement('td');
      tdCnt.dir = 'ltr';
      tdCnt.textContent = String(r.count);

      const tdEmp = document.createElement('td');
      tdEmp.dir = 'ltr';
      tdEmp.textContent = hasTrials ? `${(r.empProb * 100).toFixed(2)}%` : '—';

      const tdTheo = document.createElement('td');
      tdTheo.dir = 'ltr';
      tdTheo.textContent = `${(r.theoProb * 100).toFixed(2)}%`;

      const tdDiff = document.createElement('td');
      tdDiff.dir = 'ltr';
      if (!hasTrials) {
        tdDiff.textContent = '—';
      } else {
        const pctDiff = r.diff * 100;
        tdDiff.textContent = `${pctDiff >= 0 ? '+' : ''}${pctDiff.toFixed(2)}%`;
      }

      tr.append(tdBin, tdCnt, tdEmp, tdTheo, tdDiff);
      frag.append(tr);
    }
    binsTbody.append(frag);
    distSvg.setAttribute('aria-label', `${expDisplayName(currentKind, t)} (n = ${summary.trials})`);
  }

  function rebuildExperiment(initialTrials = 500, recordInteraction = true) {
    manualCopyBox.hidden = true;
    syncStepperButtons();
    paramInput.removeAttribute('aria-invalid');

    const v = ProbCore.validateExperimentSpec(currentKind, paramInput.value);
    if (!v.ok) {
      isValidState = false;
      labState = null;
      paramInput.setAttribute('aria-invalid', 'true');
      validationMsg.textContent = fmt(T().errParamRange, { min: v.min, max: v.max });
      validationMsg.hidden = false;
      renderAll();
      return;
    }

    if (recordInteraction) hasUserInteracted = true;

    try {
      const st = ProbCore.createExperimentState(v.spec);
      if (initialTrials > 0) {
        ProbCore.runTrials(st, initialTrials, getCryptoNext());
      }
      labState = st;
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        isValidState = false;
        labState = null;
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
        renderAll();
      }
      return;
    }

    isValidState = true;
    savedParams[currentKind] = String(v.spec.param);
    validationMsg.hidden = true;
    validationMsg.textContent = '';
    saveSafePrefs();
    renderAll();
  }

  function executeBatch(batchSize) {
    if (!isValidState || !labState) return;
    hasUserInteracted = true;
    manualCopyBox.hidden = true;
    try {
      ProbCore.runTrials(labState, batchSize, getCryptoNext());
      renderAll();
    } catch (err) {
      if (err && err.code === 'ERR_NO_WEB_CRYPTO') {
        validationMsg.textContent = T().errNoCrypto;
        validationMsg.hidden = false;
      }
    }
  }

  // R151 / R189 / R259: Three-tier honest copy
  let activeCopySeq = 0;
  async function copyTextHonest(textToCopy, successMsg) {
    const t = T();
    const str = String(textToCopy ?? '');
    if (!str) return false;
    const mySeq = ++activeCopySeq;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(str);
        if (mySeq !== activeCopySeq) return false;
        manualCopyBox.hidden = true;
        showToast(successMsg || t.copiedToast);
        return true;
      } catch {
        if (mySeq !== activeCopySeq) return false;
      }
    }

    const prevFocus = document.activeElement;
    let execOk = false;
    try {
      const area = document.createElement('textarea');
      area.value = str;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '0';
      area.style.left = '0';
      area.style.opacity = '0';
      document.body.append(area);
      area.focus();
      area.select();
      area.setSelectionRange(0, area.value.length);
      execOk = document.execCommand('copy') === true;
      area.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch {}
      }
    } catch {
      execOk = false;
    }

    if (mySeq !== activeCopySeq) return false;
    if (execOk) {
      manualCopyBox.hidden = true;
      showToast(successMsg || t.copiedToast);
      return true;
    }

    manualCopyArea.value = str;
    manualCopyBox.hidden = false;
    try {
      manualCopyArea.focus();
      manualCopyArea.select();
    } catch {}
    showToast(t.copyFailedToast, 2600);
    return false;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.appName;

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', t.shortName || t.appName);

    const manifestLink = el('manifestLink');
    if (manifestLink && location.protocol !== 'file:') {
      manifestLink.setAttribute('href', code === 'en' ? './manifest.webmanifest' : `./manifest-${code}.webmanifest`);
    }

    languageSelect.options[0].textContent = t.auto;
    languageSelect.value = choice || 'auto';

    el('language').setAttribute('aria-label', t.language);
    el('help').setAttribute('aria-label', t.help);
    el('close').setAttribute('aria-label', t.close);
    el('share').setAttribute('aria-label', t.share);
    paramDec.setAttribute('aria-label', t.decParamAria);
    paramInc.setAttribute('aria-label', t.incParamAria);
    if (settingsPanel && t.settingsAria) settingsPanel.setAttribute('aria-label', t.settingsAria);
    if (expModeGroup && t.expGroupAria) expModeGroup.setAttribute('aria-label', t.expGroupAria);

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }

    syncParamLabel();

    if (!labState && isValidState) {
      rebuildExperiment(500, false);
    } else if (!isValidState) {
      const v = ProbCore.validateExperimentSpec(currentKind, paramInput.value);
      if (!v.ok) validationMsg.textContent = fmt(t.errParamRange, { min: v.min, max: v.max });
      renderAll();
    } else {
      renderAll();
    }

    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb && location.protocol !== 'file:') {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'probability-lab', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
  }

  languageSelect.onchange = () => {
    choice = matchLanguage(languageSelect.value) || '';
    try {
      if (choice) localStorage.setItem(langStorageKey, choice);
      else localStorage.removeItem(langStorageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => {
    if (!choice) translate();
  });

  el('help').onclick = () => helpDialog.showModal();

  el('share').onclick = async () => {
    const t = T();
    const url = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    let text = t.appName;
    if (isValidState && labState && labState.trials > 0) {
      const s = ProbCore.summarizeState(labState);
      text = `${t.appName} — ${expDisplayName(currentKind, t)} (n=${s.trials}, μ=${s.empMean.toFixed(2)}/${s.theoMean.toFixed(2)}, Max|ΔP|=${(s.maxAbsDiff * 100).toFixed(2)}%)`;
    }
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(url ? { title: t.appName, text, url } : { title: t.appName, text });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextHonest(url ? `${text}\n${url}` : text, url ? t.shareCopied : t.copiedToast);
  };

  for (const btn of expBtns) {
    btn.onclick = () => {
      if (btn.dataset.kind === currentKind) return;
      setKindUI(btn.dataset.kind, false);
      rebuildExperiment(500, true);
    };
  }

  run1000Btn.onclick = () => executeBatch(1000);
  run1Btn.onclick = () => executeBatch(1);
  run100Btn.onclick = () => executeBatch(100);
  run10000Btn.onclick = () => executeBatch(10000);
  resetTrialsBtn.onclick = () => rebuildExperiment(0, true);

  function adjustParam(delta) {
    const bounds = ProbCore.EXP_BOUNDS[currentKind] || ProbCore.EXP_BOUNDS.coins;
    const norm = ProbCore.normalizeDigits(paramInput.value);
    const cur = /^\d+$/.test(norm) ? Number(norm) : bounds.def;
    const step = currentKind === 'normal' ? delta * 2 : delta;
    paramInput.value = String(Math.min(bounds.max, Math.max(bounds.min, cur + step)));
    rebuildExperiment(500, true);
  }

  paramDec.onclick = () => adjustParam(-1);
  paramInc.onclick = () => adjustParam(1);

  paramInput.addEventListener('input', () => rebuildExperiment(500, true));

  copyStatsBtn.onclick = () => {
    if (!isValidState || !labState) return;
    const t = T();
    const txt = ProbCore.formatLabPlainText(labState, {
      expName: expDisplayName(currentKind, t),
      colBin: t.colBin,
      colCount: t.colCount,
      colEmp: t.colEmpirical,
      colTheo: t.colTheory
    });
    copyTextHonest(txt, t.copiedToast);
  };

  exportCsvBtn.onclick = () => {
    if (!isValidState || !labState) return;
    const t = T();
    const csv = ProbCore.formatLabCsv(labState, {
      colBin: t.colBin,
      colCount: t.colCount,
      colEmp: t.colEmpirical,
      colTheo: t.colTheory,
      colDiff: 'Delta'
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `probability-lab-${currentKind}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(t.exportedCsvToast);
  };

  let resizeRaf = 0;
  window.addEventListener('resize', () => {
    if (!isValidState || !labState) return;
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      if (isValidState && labState) renderChart(ProbCore.summarizeState(labState));
    });
  });

  document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat) return;
    if (helpDialog.open) return;
    const active = document.activeElement;
    const tag = active ? active.tagName : '';
    const isActiveSegRadio = tag === 'BUTTON' && active.getAttribute('role') === 'radio' && active.getAttribute('aria-checked') === 'true';
    if (!isActiveSegRadio && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SUMMARY', 'A'].includes(tag)) return;
    if (!run1000Btn.disabled) {
      e.preventDefault();
      executeBatch(1000);
    }
  });

  loadSafePrefs();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
