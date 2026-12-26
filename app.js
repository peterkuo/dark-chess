'use strict';

(() => {
  const E = DarkChessEngine;
  const AI = DarkChessAI;
  const Classics = DarkChessClassics;
  const PvP = typeof BoardPvP !== 'undefined' ? BoardPvP : null;
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const STORAGE_PREFIX = 'dark-chess:';
  const PREFS_KEY = STORAGE_PREFIX + 'prefs';
  const PREFS_SCHEMA_VERSION = 1;
  const DEFAULT_PREFS = {
    schemaVersion: PREFS_SCHEMA_VERSION,
    lang: 'auto',
    level: DarkChessConfig.defaultLevel,
    evalStrength: 'std',
    theme: 'warm',
    assist: 'off',
    rules: {
      cannonChain: false,
      darkCapture: 'enemy',
      drawLimit: 50,
      forbidChase: true
    }
  };

  function safeGetItem(k) {
    try { return localStorage.getItem(k); } catch { return null; }
  }
  function safeSetItem(k, v) {
    try { localStorage.setItem(k, String(v)); } catch {}
  }
  function safeRemoveItem(k) {
    try { localStorage.removeItem(k); } catch {}
  }

  function sanitizePrefs(raw) {
    const obj = raw && typeof raw === 'object' ? raw : {};
    const validThemes = new Set(['warm', 'wood', 'green']);
    const validStrengths = new Set(['fast', 'std', 'deep']);
    const validAssists = new Set(['off', 'both', 'red', 'black']);
    const lv = Number(obj.level);
    return {
      schemaVersion: PREFS_SCHEMA_VERSION,
      lang: typeof obj.lang === 'string' && obj.lang.trim() ? obj.lang : 'auto',
      level: Number.isFinite(lv) ? Math.max(1, Math.min(6, Math.round(lv))) : DarkChessConfig.defaultLevel,
      evalStrength: validStrengths.has(obj.evalStrength) ? obj.evalStrength : 'std',
      theme: validThemes.has(obj.theme) ? obj.theme : 'warm',
      assist: validAssists.has(obj.assist) ? obj.assist : 'off',
      rules: E.normalizeRules(obj.rules)
    };
  }

  function loadPrefs() {
    const rawJson = safeGetItem(PREFS_KEY);
    if (rawJson) {
      try {
        const parsed = JSON.parse(rawJson);
        if (parsed && typeof parsed === 'object' && parsed.schemaVersion === PREFS_SCHEMA_VERSION) {
          return sanitizePrefs(parsed);
        }
        // Migrate older schema objects safely without crashing
        if (parsed && typeof parsed === 'object') {
          const migrated = sanitizePrefs(parsed);
          safeSetItem(PREFS_KEY, JSON.stringify(migrated));
          return migrated;
        }
      } catch {
        // Corrupted JSON falls back cleanly to legacy keys or defaults
      }
    }
    const legacy = {
      schemaVersion: PREFS_SCHEMA_VERSION,
      lang: safeGetItem(STORAGE_PREFIX + 'lang') || DEFAULT_PREFS.lang,
      level: Number(safeGetItem(STORAGE_PREFIX + 'level') || DEFAULT_PREFS.level),
      evalStrength: safeGetItem(STORAGE_PREFIX + 'evalStrength') || DEFAULT_PREFS.evalStrength,
      theme: safeGetItem(STORAGE_PREFIX + 'theme') || DEFAULT_PREFS.theme,
      assist: safeGetItem(STORAGE_PREFIX + 'assist') || DEFAULT_PREFS.assist,
      rules: {
        cannonChain: safeGetItem(STORAGE_PREFIX + 'rule:cannonChain') === '1',
        darkCapture: safeGetItem(STORAGE_PREFIX + 'rule:darkCapture') || 'enemy',
        drawLimit: Number(safeGetItem(STORAGE_PREFIX + 'rule:drawLimit') || '50'),
        forbidChase: safeGetItem(STORAGE_PREFIX + 'rule:forbidChase') !== '0'
      }
    };
    return sanitizePrefs(legacy);
  }

  const prefs = loadPrefs();
  function persistPrefs() {
    prefs.schemaVersion = PREFS_SCHEMA_VERSION;
    safeSetItem(PREFS_KEY, JSON.stringify(prefs));
  }
  function savePref(k, v) {
    if (k === 'lang') prefs.lang = v;
    else if (k === 'level') prefs.level = Number(v) || DarkChessConfig.defaultLevel;
    else if (k === 'evalStrength') prefs.evalStrength = v;
    else if (k === 'theme') prefs.theme = v;
    else if (k === 'assist') prefs.assist = v;
    else if (k === 'rules') prefs.rules = E.normalizeRules(v);
    persistPrefs();
  }
  function resetSavedPrefs() {
    safeRemoveItem(PREFS_KEY);
    for (const key of ['lang', 'level', 'evalStrength', 'theme', 'assist', 'rule:cannonChain', 'rule:darkCapture', 'rule:drawLimit', 'rule:forbidChase']) {
      safeRemoveItem(STORAGE_PREFIX + key);
    }
  }

  // ---------------- App State ----------------
  let langPref = prefs.lang;
  let activeLang = 'en';
  let mode = 'solo'; // 'solo' | 'local' | 'online' | 'spectate' | 'study' | 'setup'
  let aiLevel = prefs.level;
  let evalStrength = prefs.evalStrength;
  let theme = prefs.theme;
  let assistMode = prefs.assist;
  let rules = E.normalizeRules(prefs.rules);

  let state = E.createInitialState({ rules });
  let humanColor = null; // In solo mode: null before first flip, then firstColor (or swapped)
  let selectedSq = -1;
  let viewPly = null; // null = live tip, number = inspecting history ply
  let evalActive = false;
  let lastEval = null;
  let aiTimer = null;
  let newGameArmed = false;
  let newGameArmTimer = null;

  // Study mode state
  let studyItem = null;
  let studyStep = 0;
  let studyStates = [];
  let studyPlayTimer = null;
  let studyGuessMode = false;
  let studyCat = 'all';
  let savedStudyContext = null;

  // Setup mode state
  let setupBoard = new Int8Array(E.SIZE);
  let setupHidden = new Uint8Array(E.SIZE);
  let setupBrush = 7; // piece code or E.HIDDEN_MARK

  // P2P state
  let pvpSession = null;
  let pvpProto = null;
  let pvpRole = null; // 'host' | 'guest' | 'spectator'
  let pvpRoomCode = '';
  let pvpMyColor = null;
  let pvpPendingRequest = null;

  // ---------------- DOM Refs ----------------
  const $ = id => document.getElementById(id);
  const el = {
    version: $('version'),
    modeBadge: $('modeBadge'),
    levelSelect: $('levelSelect'),
    pvpRoomBadge: $('pvpRoomBadge'),
    pvpRulesBtn: $('pvpRulesBtn'),
    language: $('language'),
    quickShareBtn: $('quickShareBtn'),
    helpBtn: $('help'),
    statusText: $('statusText'),
    statusMeta: $('statusMeta'),
    endChainBtn: $('endChainBtn'),
    resumeAiBtn: $('resumeAiBtn'),
    backToStudyBtn: $('backToStudyBtn'),
    pvpConsentBanner: $('pvpConsentBanner'),
    pvpConsentText: $('pvpConsentText'),
    pvpAcceptBtn: $('pvpAcceptBtn'),
    pvpDeclineBtn: $('pvpDeclineBtn'),
    boardWrap: $('boardWrap'),
    boardSvg: $('boardSvg'),
    poolBar: $('poolBar'),
    studyBar: $('studyBar'),
    studyItemTitle: $('studyItemTitle'),
    studyItemSummary: $('studyItemSummary'),
    studyFirstBtn: $('studyFirstBtn'),
    studyPrevBtn: $('studyPrevBtn'),
    studyPlayBtn: $('studyPlayBtn'),
    studyNextBtn: $('studyNextBtn'),
    studyGuessBtn: $('studyGuessBtn'),
    studyTakeoverBtn: $('studyTakeoverBtn'),
    setupBar: $('setupBar'),
    setupPalette: $('setupPalette'),
    setupTurnSelect: $('setupTurnSelect'),
    setupClearBtn: $('setupClearBtn'),
    setupHiddenBtn: $('setupHiddenBtn'),
    setupShareBtn: $('setupShareBtn'),
    setupApplyBtn: $('setupApplyBtn'),
    evalPanel: $('evalPanel'),
    evalSummary: $('evalSummary'),
    evalBadge: $('evalBadge'),
    evalBarFill: $('evalBarFill'),
    evalLines: $('evalLines'),
    moveLog: $('moveLog'),
    undoBtn: $('undoBtn'),
    redoBtn: $('redoBtn'),
    swapBtn: $('swapBtn'),
    evalBtn: $('evalBtn'),
    evalStrengthSelect: $('evalStrengthSelect'),
    newGameBtn: $('newGameBtn'),
    modeMenuBtn: $('modeMenuBtn'),
    pvpActionBar: $('pvpActionBar'),
    pvpOfferDrawBtn: $('pvpOfferDrawBtn'),
    pvpResignBtn: $('pvpResignBtn'),
    pvpLeaveBtn: $('pvpLeaveBtn'),
    modeDialog: $('modeDialog'),
    studyDialog: $('studyDialog'),
    studySearchInput: $('studySearchInput'),
    studyList: $('studyList'),
    ioDialog: $('ioDialog'),
    ioTextarea: $('ioTextarea'),
    ioCopyRecordBtn: $('ioCopyRecordBtn'),
    ioDownloadTxtBtn: $('ioDownloadTxtBtn'),
    ioCopyPublicCodeBtn: $('ioCopyPublicCodeBtn'),
    ioImportBtn: $('ioImportBtn'),
    pvpDialog: $('pvpDialog'),
    pvpCreateBtn: $('pvpCreateBtn'),
    pvpCodeInput: $('pvpCodeInput'),
    pvpJoinBtn: $('pvpJoinBtn'),
    pvpSpectateBtn: $('pvpSpectateBtn'),
    pvpDialogStatus: $('pvpDialogStatus'),
    shareDialog: $('shareDialog'),
    shareQrBox: $('shareQrBox'),
    shareUrlBox: $('shareUrlBox'),
    shareNativeBtn: $('shareNativeBtn'),
    shareCopyLinkBtn: $('shareCopyLinkBtn'),
    shareCopyCodeBtn: $('shareCopyCodeBtn'),
    shareCopyRoomBtn: $('shareCopyRoomBtn'),
    shareCopySpectateBtn: $('shareCopySpectateBtn'),
    errorRescueBar: $('errorRescueBar'),
    errorRescueText: $('errorRescueText'),
    errorResetBtn: $('errorResetBtn'),
    errorReloadBtn: $('errorReloadBtn'),
    errorDismissBtn: $('errorDismissBtn'),
    helpDialog: $('helpDialog'),
    helpRulesText: $('helpRulesText'),
    helpEvalText: $('helpEvalText'),
    helpP2pText: $('helpP2pText'),
    optCannonChain: $('optCannonChain'),
    optDarkCapture: $('optDarkCapture'),
    optDrawLimit: $('optDrawLimit'),
    optForbidChase: $('optForbidChase'),
    optAssistMode: $('optAssistMode'),
    optTheme: $('optTheme'),
    appToast: $('appToast')
  };

  // ---------------- Global Error Rescue Escape Hatch ----------------
  let errorShown = false;
  function showErrorRescue() {
    if (errorShown || !el.errorRescueBar) return;
    errorShown = true;
    try {
      if (typeof messages !== 'undefined' && el.errorRescueText) {
        el.errorRescueText.textContent = t('errorBanner');
      }
    } catch {}
    el.errorRescueBar.hidden = false;
  }
  window.addEventListener('error', ev => {
    // Ignore benign cross-origin script errors without details
    if (ev && ev.message === 'ResizeObserver loop limit exceeded') return;
    showErrorRescue();
  });
  window.addEventListener('unhandledrejection', ev => {
    const reason = ev && ev.reason;
    // Ignore user-cancelled share sheets or clipboard denials
    if (reason && (reason.name === 'AbortError' || reason.name === 'NotAllowedError')) return;
    showErrorRescue();
  });

  // Expose safe update check for site.js
  window.darkChessCanApplyUpdate = () => state.ply === 0 && mode !== 'online';

  // ---------------- Localization ----------------
  function t(key) {
    return (messages[activeLang] && messages[activeLang][key]) || messages.en[key] || key;
  }

  function resolveLang() {
    const urlLang = new URLSearchParams(location.search).get('lang');
    if (urlLang && matchLanguage(urlLang)) return matchLanguage(urlLang);
    if (langPref && langPref !== 'auto' && messages[langPref]) return langPref;
    return detectLanguage(navigator.languages, navigator.language);
  }

  function applyLanguage() {
    activeLang = resolveLang();
    document.documentElement.lang = activeLang;
    document.documentElement.dir = activeLang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const node of document.querySelectorAll('[data-text]')) {
      const k = node.dataset.text;
      if (k) node.textContent = t(k);
    }
    for (const node of document.querySelectorAll('[data-placeholder]')) {
      const k = node.dataset.placeholder;
      if (k) node.placeholder = t(k);
    }

    el.helpRulesText.innerHTML = t('helpRules');
    el.helpEvalText.innerHTML = t('helpEval');
    el.helpP2pText.innerHTML = t('helpP2p');

    // Rebuild level selector labels
    el.levelSelect.replaceChildren();
    for (const lv of DarkChessConfig.levels) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = t('level' + lv);
      if (lv === aiLevel) opt.selected = true;
      el.levelSelect.appendChild(opt);
    }

    // Rebuild language selector
    el.language.replaceChildren();
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('auto');
    if (langPref === 'auto') autoOpt.selected = true;
    el.language.appendChild(autoOpt);
    for (const [code, pack] of Object.entries(messages)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = pack.name;
      if (langPref === code) opt.selected = true;
      el.language.appendChild(opt);
    }

    // Keep study header localized when switching languages mid-study
    if (mode === 'study' && studyItem) {
      el.studyItemTitle.textContent = Classics.localized(studyItem.title, activeLang);
      el.studyItemSummary.textContent = Classics.localized(studyItem.summary, activeLang);
    }

    disarmNewGame();
    renderAll();
  }

  // ---------------- Toast & Clipboard ----------------
  let toastTimer = null;
  function showToast(msg, durationMs) {
    el.appToast.textContent = msg;
    el.appToast.classList.add('is-visible');
    try {
      if (el.appToast.matches(':popover-open')) el.appToast.hidePopover();
      el.appToast.showPopover();
    } catch {
      el.appToast.style.display = 'block';
    }
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.appToast.classList.remove('is-visible');
      try { el.appToast.hidePopover(); } catch { el.appToast.style.display = 'none'; }
    }, durationMs || 1800);
  }

  function disarmNewGame() {
    newGameArmed = false;
    if (newGameArmTimer) { clearTimeout(newGameArmTimer); newGameArmTimer = null; }
    if (el.newGameBtn) {
      el.newGameBtn.classList.remove('confirm-danger');
      const lbl = el.newGameBtn.querySelector('[data-text]');
      if (lbl) lbl.textContent = t('newGame');
    }
  }

  function syncEvalButton() {
    if (!el.evalBtn) return;
    const active = evalActive && mode !== 'setup' && mode !== 'spectate';
    el.evalBtn.classList.toggle('is-active', active);
    el.evalBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  function formatRoomRulesSummary() {
    const r = displayedState().rules;
    const darkMap = {
      enemy: t('ruleDarkEnemy'),
      off: t('ruleDarkOff'),
      always: t('ruleDarkAlways')
    };
    const assistMap = {
      off: t('assistOff'),
      both: t('assistBoth'),
      red: t('assistRed'),
      black: t('assistBlack')
    };
    const parts = [
      t('ruleCannonChain') + ': ' + (r.cannonChain ? t('ruleOn') : t('ruleOff')),
      t('ruleDarkCapture') + ': ' + (darkMap[r.darkCapture] || r.darkCapture),
      t('ruleDrawLimit') + ': ' + (r.drawLimit > 0 ? r.drawLimit : t('ruleDrawOff')),
      t('ruleForbidChase') + ': ' + (r.forbidChase ? t('ruleOn') : t('ruleOff')),
      t('assistLabel') + ': ' + (assistMap[assistMode] || assistMode)
    ];
    return parts.join(' · ');
  }

  function legacyCopy(str) {
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  async function copyText(str, okMsg) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        showToast(okMsg || t('copied'));
        return true;
      }
    } catch {}
    if (legacyCopy(str)) {
      showToast(okMsg || t('copied'));
      return true;
    }
    if (el.shareDialog && el.shareDialog.open && el.shareUrlBox) {
      el.shareUrlBox.value = str;
      el.shareUrlBox.hidden = false;
      el.shareUrlBox.select();
    } else if (el.ioDialog && el.ioDialog.open && el.ioTextarea) {
      el.ioTextarea.value = str;
      el.ioTextarea.select();
    }
    showToast(t('copyFallback'));
    return false;
  }

  // ---------------- Current Displayed State ----------------
  function displayedState() {
    if (mode === 'setup') {
      return E.createInitialState({
        board: setupBoard,
        hidden: setupHidden,
        turn: el.setupTurnSelect.value || null,
        rules
      });
    }
    if (mode === 'study' && studyStates.length) {
      return studyStates[studyStep] || studyStates[0];
    }
    if (viewPly !== null) {
      return E.stateAtPly(state, viewPly);
    }
    return state;
  }

  function isViewingHistory() {
    return viewPly !== null && viewPly < state.history.length;
  }

  // ---------------- Board SVG Rendering ----------------
  function svgEl(tag, attrs) {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
    return n;
  }

  function renderBoard() {
    const svg = el.boardSvg;
    svg.replaceChildren();

    const st = displayedState();
    const pub = E.getPublicState(st);
    const legal = (mode === 'setup' || mode === 'spectate' || (mode === 'study' && !studyGuessMode))
      ? [] : E.getPublicLegalMoves(pub);

    const cell = 80;
    const padX = 20;
    const padY = 20;

    // Tactile SVG gradients (pure inline vector, zero external assets)
    const defs = svgEl('defs');
    const faceGrad = svgEl('radialGradient', { id: 'dcPieceFace', cx: '35%', cy: '30%', r: '72%' });
    faceGrad.append(
      svgEl('stop', { offset: '0%', 'stop-color': '#fffbf0' }),
      svgEl('stop', { offset: '70%', 'stop-color': '#f3e7cf' }),
      svgEl('stop', { offset: '100%', 'stop-color': '#dfc99e' })
    );
    const backGrad = svgEl('radialGradient', { id: 'dcPieceBack', cx: '35%', cy: '28%', r: '74%' });
    backGrad.append(
      svgEl('stop', { offset: '0%', 'stop-color': '#8c6642' }),
      svgEl('stop', { offset: '68%', 'stop-color': '#67492e' }),
      svgEl('stop', { offset: '100%', 'stop-color': '#49321e' })
    );
    defs.append(faceGrad, backGrad);
    svg.appendChild(defs);

    // Board background & grid lines
    const gridStroke = theme === 'warm' ? '#8c724c' : theme === 'wood' ? '#a6875c' : '#8cb39f';
    const coordColor = theme === 'warm' ? '#57442a' : '#e0d6c3';
    svg.appendChild(svgEl('rect', {
      x: padX, y: padY, width: cell * 8, height: cell * 4,
      rx: 8, fill: 'none', stroke: gridStroke, 'stroke-width': 2.5
    }));

    for (let r = 1; r < 4; r++) {
      svg.appendChild(svgEl('line', {
        x1: padX, y1: padY + r * cell, x2: padX + cell * 8, y2: padY + r * cell,
        stroke: gridStroke, 'stroke-width': 1.5
      }));
    }
    for (let c = 1; c < 8; c++) {
      svg.appendChild(svgEl('line', {
        x1: padX + c * cell, y1: padY, x2: padX + c * cell, y2: padY + cell * 4,
        stroke: gridStroke, 'stroke-width': 1.5
      }));
    }

    // Coordinates A..H and 1..4
    for (let c = 0; c < 8; c++) {
      const txt = svgEl('text', {
        x: padX + c * cell + cell / 2, y: 14,
        'text-anchor': 'middle', 'font-size': 11, fill: coordColor, 'font-weight': 600
      });
      txt.textContent = String.fromCharCode(65 + c);
      svg.appendChild(txt);
    }
    for (let r = 0; r < 4; r++) {
      const txt = svgEl('text', {
        x: 10, y: padY + r * cell + cell / 2 + 4,
        'text-anchor': 'middle', 'font-size': 11, fill: coordColor, 'font-weight': 600
      });
      txt.textContent = String(r + 1);
      svg.appendChild(txt);
    }

    // Last move highlight
    const lastEntry = st.history.length ? st.history[st.history.length - 1] : null;
    if (lastEntry && mode !== 'setup') {
      for (const sq of [lastEntry.from, lastEntry.to]) {
        if (sq >= 0 && sq < 32) {
          const r = Math.floor(sq / 8), c = sq % 8;
          svg.appendChild(svgEl('rect', {
            x: padX + c * cell + 3, y: padY + r * cell + 3,
            width: cell - 6, height: cell - 6, rx: 6,
            fill: 'rgba(218, 165, 32, 0.24)'
          }));
        }
      }
    }

    // Legal targets for currently selected piece
    const targetMoves = selectedSq >= 0 ? legal.filter(m => m.from === selectedSq && m.type !== 'flip' && m.type !== 'end_chain') : [];
    const targetMap = new Map(targetMoves.map(m => [m.to, m]));

    // Eval best move highlight
    const bestEvalMove = evalActive && lastEval && lastEval.bestMove ? lastEval.bestMove : null;

    // Render 32 cells & pieces
    for (let i = 0; i < 32; i++) {
      const r = Math.floor(i / 8);
      const c = i % 8;
      const cx = padX + c * cell + cell / 2;
      const cy = padY + r * cell + cell / 2;

      const g = svgEl('g', { 'data-sq': i });
      // Hit area
      g.appendChild(svgEl('rect', {
        x: padX + c * cell, y: padY + r * cell, width: cell, height: cell,
        fill: 'transparent'
      }));

      // Selected ring
      if (i === selectedSq) {
        g.appendChild(svgEl('rect', {
          x: padX + c * cell + 3, y: padY + r * cell + 3,
          width: cell - 6, height: cell - 6, rx: 8,
          fill: 'rgba(56, 87, 74, 0.22)', stroke: '#38574a', 'stroke-width': 2.5
        }));
      }

      // Piece rendering
      const p = pub.publicBoard[i];
      if (p === E.HIDDEN_MARK) {
        g.appendChild(svgEl('circle', {
          cx, cy: cy + 2.5, r: 30, fill: 'rgba(0,0,0,0.24)'
        }));
        g.appendChild(svgEl('circle', {
          cx, cy, r: 30, fill: 'url(#dcPieceBack)', stroke: '#422d1a', 'stroke-width': 2.2
        }));
        g.appendChild(svgEl('circle', {
          cx, cy, r: 23, fill: 'none', stroke: '#bfa074', 'stroke-width': 1.4
        }));
        const mark = svgEl('text', {
          x: cx, y: cy + 7, 'text-anchor': 'middle', 'font-size': 20,
          fill: '#e2cba5', 'font-weight': 700
        });
        mark.textContent = '?';
        g.appendChild(mark);
      } else if (p !== 0) {
        const isRed = p > 0;
        const ink = isRed ? '#b02420' : '#1b211e';
        g.appendChild(svgEl('circle', {
          cx, cy: cy + 2.5, r: 30, fill: 'rgba(0,0,0,0.22)'
        }));
        g.appendChild(svgEl('circle', {
          cx, cy, r: 30, fill: 'url(#dcPieceFace)', stroke: '#ae8e5b', 'stroke-width': 2.2
        }));
        g.appendChild(svgEl('circle', {
          cx, cy, r: 24, fill: 'none', stroke: ink, 'stroke-width': 1.65
        }));
        const label = svgEl('text', {
          x: cx, y: cy + 10, 'text-anchor': 'middle', 'font-size': 27,
          fill: ink, 'font-weight': 700
        });
        label.textContent = E.pieceLabel(p);
        g.appendChild(label);
      }

      // Legal move indicator
      const tm = targetMap.get(i);
      if (tm) {
        if (tm.type === 'move') {
          g.appendChild(svgEl('circle', { cx, cy, r: 9, fill: 'rgba(56, 87, 74, 0.72)' }));
        } else {
          g.appendChild(svgEl('circle', {
            cx, cy, r: 32, fill: 'none', stroke: '#d6453a', 'stroke-width': 3.5,
            'stroke-dasharray': tm.type === 'dark_capture' ? '6 4' : ''
          }));
        }
      }

      // Eval best-move marker
      if (bestEvalMove) {
        if (bestEvalMove.type === 'flip' && bestEvalMove.to === i) {
          g.appendChild(svgEl('circle', {
            cx, cy, r: 33, fill: 'none', stroke: '#2c8c68', 'stroke-width': 3.5
          }));
        } else if (bestEvalMove.from === i || bestEvalMove.to === i) {
          g.appendChild(svgEl('circle', {
            cx, cy, r: 33, fill: 'none',
            stroke: bestEvalMove.from === i ? '#2c8c68' : '#e07b22', 'stroke-width': 3
          }));
        }
      }

      g.addEventListener('click', () => onSquareClick(i));
      svg.appendChild(g);
    }

    // Eval arrow for move/capture
    if (bestEvalMove && bestEvalMove.from !== bestEvalMove.to) {
      const fx = padX + (bestEvalMove.from % 8) * cell + cell / 2;
      const fy = padY + Math.floor(bestEvalMove.from / 8) * cell + cell / 2;
      const tx = padX + (bestEvalMove.to % 8) * cell + cell / 2;
      const ty = padY + Math.floor(bestEvalMove.to / 8) * cell + cell / 2;
      svg.appendChild(svgEl('line', {
        x1: fx, y1: fy, x2: tx, y2: ty,
        stroke: '#2c8c68', 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.85,
        'pointer-events': 'none'
      }));
    }
  }

  function renderPoolBar() {
    const st = displayedState();
    const pub = E.getPublicState(st);
    el.poolBar.replaceChildren();
    const head = document.createElement('div');
    head.className = 'pool-head';
    head.textContent = t('unrevealedPool') + ' (' + pub.hiddenCount + ')';
    el.poolBar.appendChild(head);

    const rows = [
      { cls: 'red', pieces: [7, 6, 5, 4, 3, 2, 1] },
      { cls: 'black', pieces: [-7, -6, -5, -4, -3, -2, -1] }
    ];
    for (const row of rows) {
      const grid = document.createElement('div');
      grid.className = 'pool-grid';
      for (const p of row.pieces) {
        const cnt = pub.unrevealedCounts[p] || 0;
        const cell = document.createElement('span');
        cell.className = 'pool-cell ' + row.cls + (cnt <= 0 ? ' is-empty' : '');
        cell.textContent = E.pieceLabel(p) + cnt;
        grid.appendChild(cell);
      }
      el.poolBar.appendChild(grid);
    }
  }

  function renderStatus() {
    const st = displayedState();
    const pub = E.getPublicState(st);

    const modeLabels = {
      solo: t('modeSolo'),
      local: t('modeLocal'),
      online: t('modeOnline'),
      study: t('modeStudy'),
      setup: t('modeSetup'),
      spectate: t('modeSpectate')
    };
    el.modeBadge.textContent = modeLabels[mode] || '';

    if (mode === 'setup') {
      el.statusText.textContent = t('setupTitle');
    } else if (st.status !== 'playing') {
      const winText = st.status === 'r_win' ? t('statusWinRed') : st.status === 'b_win' ? t('statusWinBlack') : t('statusDraw');
      const reasonMap = {
        captured_all: t('reasonCapturedAll'),
        no_moves: t('reasonNoMoves'),
        no_progress: t('reasonNoProgress'),
        repetition: t('reasonRepetition'),
        chase_loss: t('reasonChaseLoss'),
        resign: t('reasonResign'),
        agreement: t('reasonAgreement')
      };
      el.statusText.textContent = winText + (st.reason ? ' · ' + (reasonMap[st.reason] || st.reason) : '');
    } else if (st.chainSquare >= 0) {
      el.statusText.textContent = t('chainPrompt');
    } else if (st.turn === null) {
      el.statusText.textContent = t('turnFirstFlip');
    } else {
      el.statusText.textContent = st.turn === 'r' ? t('turnRed') : t('turnBlack');
    }

    el.statusMeta.replaceChildren();
    const activeRuleTags = [];
    if (st.rules.cannonChain) activeRuleTags.push(t('ruleTagChain'));
    if (st.rules.darkCapture === 'always') activeRuleTags.push(t('ruleTagDarkAlways'));
    else if (st.rules.darkCapture === 'off') activeRuleTags.push(t('ruleTagDarkOff'));
    for (const tagText of activeRuleTags) {
      const tag = document.createElement('span');
      tag.className = 'rule-tag';
      tag.textContent = tagText;
      el.statusMeta.appendChild(tag);
    }
    const metaInfo = document.createElement('span');
    metaInfo.textContent = t('hiddenRemain') + ' ' + pub.hiddenCount +
      (st.rules.drawLimit > 0 ? ' · ' + t('noProgressLabel') + ' ' + st.noProgressPly + '/' + st.rules.drawLimit : '');
    el.statusMeta.appendChild(metaInfo);

    el.endChainBtn.hidden = !(st.status === 'playing' && st.chainSquare >= 0 && mode !== 'spectate' && mode !== 'setup');
    el.resumeAiBtn.hidden = !(mode === 'solo' && isViewingHistory() && st.status === 'playing');
    el.backToStudyBtn.hidden = !savedStudyContext;

    el.levelSelect.hidden = mode !== 'solo';
    el.pvpRoomBadge.hidden = !(mode === 'online' || mode === 'spectate');
    el.pvpRulesBtn.hidden = !(mode === 'online' || mode === 'spectate');
    el.pvpActionBar.hidden = mode !== 'online';
    el.studyBar.hidden = mode !== 'study';
    el.setupBar.hidden = mode !== 'setup';
    if (mode === 'setup' || mode === 'spectate') el.evalPanel.hidden = true;

    el.undoBtn.disabled = mode === 'setup' || mode === 'spectate' || mode === 'study' || state.history.length === 0;
    el.redoBtn.disabled = mode === 'setup' || mode === 'spectate' || mode === 'study' || mode === 'online' || state.redoStack.length === 0;
    el.swapBtn.disabled = mode !== 'solo';
    syncEvalButton();
  }

  function renderMoveLog() {
    el.moveLog.replaceChildren();
    const list = mode === 'study' && studyItem ? studyStates.slice(1).map((s, i) => s.history[s.history.length - 1]) : state.history;
    const activeIdx = mode === 'study' ? studyStep - 1 : (viewPly !== null ? viewPly - 1 : list.length - 1);

    if (!list.length) {
      const empty = document.createElement('span');
      empty.className = 'move-log-empty';
      empty.textContent = t('moveLogEmpty');
      el.moveLog.appendChild(empty);
      return;
    }

    list.forEach((entry, idx) => {
      if (!entry) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'move-chip' + (idx === activeIdx ? ' active' : '');
      btn.textContent = (idx + 1) + '. ' + entry.notation;
      btn.addEventListener('click', () => {
        if (mode === 'study') {
          studyStep = idx + 1;
          renderAll();
        } else {
          viewPly = idx + 1 === state.history.length ? null : idx + 1;
          selectedSq = -1;
          renderAll();
          if (evalActive) runEvaluation();
        }
      });
      el.moveLog.appendChild(btn);
    });
    el.moveLog.scrollTop = el.moveLog.scrollHeight;
  }

  function renderAll() {
    el.boardWrap.className = 'board-wrap theme-' + theme;
    renderBoard();
    renderPoolBar();
    renderStatus();
    renderMoveLog();
  }

  // ---------------- Evaluation ----------------
  function runEvaluation() {
    const st = displayedState();
    const pub = E.getPublicState(st);
    if (st.status !== 'playing') {
      el.evalPanel.hidden = true;
      return;
    }
    el.evalPanel.hidden = false;
    el.evalSummary.textContent = t('evalThinking');

    // In 2P online mode, enforce assist consent setting
    if (mode === 'online') {
      const allowed = assistMode === 'both' ||
        (assistMode === 'red' && pvpMyColor === 'r') ||
        (assistMode === 'black' && pvpMyColor === 'b');
      if (!allowed) {
        el.evalPanel.hidden = true;
        return;
      }
    }

    const oppLv = mode === 'solo' ? aiLevel : 6;
    lastEval = AI.evaluatePosition(pub, { strength: evalStrength, opponentLevel: oppLv });

    const pct = Math.round(lastEval.winProbRed * 100);
    el.evalBarFill.style.width = pct + '%';
    el.evalSummary.textContent = t('evalWinRed') + ' ' + pct + '%';

    if (lastEval.exact && lastEval.matePly !== null) {
      el.evalBadge.textContent = lastEval.matePly > 0
        ? t('evalExactWin').replace('{n}', String(lastEval.matePly))
        : lastEval.matePly < 0
          ? t('evalExactLoss').replace('{n}', String(Math.abs(lastEval.matePly)))
          : t('evalExactDraw');
    } else {
      const cp = lastEval.redScore;
      el.evalBadge.textContent = (cp >= 0 ? '+' : '') + (cp / 100).toFixed(1);
    }

    el.evalLines.textContent = lastEval.topMoves.map((item, idx) => {
      const m = item.move;
      const lbl = m.type === 'flip' ? 'F:' + E.sqName(m.to)
        : m.type === 'end_chain' ? 'END'
          : E.sqName(m.from) + (m.type === 'move' ? '-' : m.type === 'dark_capture' ? '*' : '×') + E.sqName(m.to);
      return '#' + (idx + 1) + ' ' + lbl;
    }).join('  ·  ');

    renderBoard();
  }

  // ---------------- Gameplay Interaction ----------------
  function clearAiTimer() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
  }

  function maybeScheduleAi() {
    clearAiTimer();
    if (mode !== 'solo' || state.status !== 'playing' || isViewingHistory()) return;
    if (state.turn === null) return; // Human flips first unless swapped
    if (humanColor && state.turn === humanColor) return;

    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (mode !== 'solo' || state.status !== 'playing') return;
      const pub = E.getPublicState(state);
      const res = AI.chooseMove(pub, aiLevel);
      if (res && res.move) {
        commitMove(res.move, false);
      }
    }, 180);
  }

  function commitMove(move, fromRemote) {
    disarmNewGame();
    if (isViewingHistory()) {
      state = E.stateAtPly(state, viewPly);
      viewPly = null;
    }

    const res = E.applyMove(state, move);
    if (!res.ok) {
      if (res.error === 'forbidden_chase') showToast(t('forbiddenChaseToast'));
      return false;
    }

    // Assign human color on first flip in solo mode
    if (mode === 'solo' && humanColor === null && state.firstColor) {
      humanColor = state.firstColor;
    }
    if (mode === 'online' && pvpMyColor === null && state.firstColor) {
      pvpMyColor = fromRemote ? E.opposite(state.firstColor) : state.firstColor;
    }

    selectedSq = state.chainSquare >= 0 ? state.chainSquare : -1;
    renderAll();
    if (evalActive) runEvaluation();

    if (mode === 'online' && !fromRemote && pvpSession && pvpProto) {
      const seq = pvpProto.nextSeq();
      pvpSession.send({ type: 'dc_move', matchId: pvpProto.getState().matchId, round: pvpProto.getState().round, seq, move });
      broadcastSpectators();
    } else if (mode === 'online' && fromRemote) {
      broadcastSpectators();
    }

    if (mode === 'solo') maybeScheduleAi();
    return true;
  }

  function onSquareClick(sq) {
    // Setup mode placement
    if (mode === 'setup') {
      if (setupBrush === E.HIDDEN_MARK) {
        if (setupHidden[sq]) { setupHidden[sq] = 0; setupBoard[sq] = 0; }
        else { setupHidden[sq] = 1; setupBoard[sq] = 1; }
      } else {
        if (!setupHidden[sq] && setupBoard[sq] === setupBrush) {
          setupBoard[sq] = 0;
        } else {
          setupHidden[sq] = 0;
          setupBoard[sq] = setupBrush;
        }
      }
      renderAll();
      return;
    }

    if (mode === 'spectate') return;

    // Study mode guess check
    if (mode === 'study') {
      if (!studyGuessMode || studyStep >= studyStates.length - 1) return;
      const expected = studyStates[studyStep + 1].history[studyStates[studyStep + 1].history.length - 1];
      const st = displayedState();
      if (expected.type === 'flip' && sq === expected.to) {
        studyStep++;
        showToast('✓ ' + expected.notation);
        renderAll();
        return;
      }
      if (selectedSq < 0) {
        if (!st.hidden[sq] && st.board[sq] !== 0 && E.colorOf(st.board[sq]) === st.turn) {
          selectedSq = sq;
          renderBoard();
        }
      } else {
        if (selectedSq === expected.from && sq === expected.to) {
          selectedSq = -1;
          studyStep++;
          showToast('✓ ' + expected.notation);
          renderAll();
        } else {
          selectedSq = -1;
          showToast('✗ ' + expected.notation);
          renderBoard();
        }
      }
      return;
    }

    const st = displayedState();
    if (st.status !== 'playing') return;

    // In solo mode, block clicking during AI turn (unless viewing history to branch)
    if (mode === 'solo' && !isViewingHistory() && humanColor && st.turn && st.turn !== humanColor) return;
    // In online mode, block clicking during opponent's turn
    if (mode === 'online') {
      if (st.turn === null && pvpRole !== 'host') return;
      if (st.turn !== null && pvpMyColor && st.turn !== pvpMyColor) return;
    }

    const pub = E.getPublicState(st);
    const legal = E.getPublicLegalMoves(pub);

    // If a piece is already selected, try move/capture/dark_capture to `sq`
    if (selectedSq >= 0) {
      const m = legal.find(x => x.from === selectedSq && x.to === sq && x.type !== 'flip' && x.type !== 'end_chain');
      if (m) {
        commitMove(m, false);
        return;
      }
    }

    // If in cannon chain, only chainSquare can be selected
    if (st.chainSquare >= 0) {
      selectedSq = st.chainSquare;
      renderBoard();
      return;
    }

    // If square is hidden, flip it
    if (pub.publicBoard[sq] === E.HIDDEN_MARK) {
      const flipMove = legal.find(x => x.type === 'flip' && x.to === sq);
      if (flipMove) {
        commitMove(flipMove, false);
      }
      return;
    }

    // Otherwise select own revealed piece
    const p = pub.publicBoard[sq];
    if (p !== 0 && E.colorOf(p) === st.turn) {
      selectedSq = selectedSq === sq ? -1 : sq;
      renderBoard();
    } else {
      selectedSq = -1;
      renderBoard();
    }
  }

  // ---------------- Study Mode ----------------
  function renderStudyList() {
    const q = (el.studySearchInput.value || '').trim().toLowerCase();
    el.studyList.replaceChildren();
    let count = 0;
    for (const item of Classics.ITEMS) {
      if (studyCat !== 'all' && item.category !== studyCat) continue;
      const title = Classics.localized(item.title, activeLang);
      const summary = Classics.localized(item.summary, activeLang);
      if (q && !(title.toLowerCase().includes(q) || summary.toLowerCase().includes(q))) continue;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'study-item';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const small = document.createElement('small');
      small.textContent = summary;
      btn.append(strong, small);
      btn.addEventListener('click', () => openStudyItem(item));
      el.studyList.appendChild(btn);
      count++;
    }
    if (count === 0) {
      const empty = document.createElement('p');
      empty.className = 'study-empty';
      empty.textContent = t('emptyStudy');
      el.studyList.appendChild(empty);
    }
  }

  function openStudyItem(item) {
    stopStudyAuto();
    const base = E.fromBoardCode(item.startCode);
    if (!base) return;
    const list = [E.cloneState(base)];
    const cur = E.cloneState(base);
    for (const tok of item.moves) {
      const mFlip = /^F:([A-H][1-4])/i.exec(tok);
      const mEnd = /^END:([A-H][1-4])/i.exec(tok);
      const mMove = /^([A-H][1-4])([-x×*])([A-H][1-4])/i.exec(tok);
      let mv = null;
      if (mFlip) { const s = E.parseSq(mFlip[1]); mv = { type: 'flip', from: s, to: s }; }
      else if (mEnd) { const s = E.parseSq(mEnd[1]); mv = { type: 'end_chain', from: s, to: s }; }
      else if (mMove) {
        mv = {
          type: mMove[2] === '-' ? 'move' : mMove[2] === '*' ? 'dark_capture' : 'capture',
          from: E.parseSq(mMove[1]),
          to: E.parseSq(mMove[3])
        };
      }
      if (mv && E.applyMove(cur, mv).ok) list.push(E.cloneState(cur));
    }
    studyItem = item;
    studyStates = list;
    studyStep = 0;
    studyGuessMode = false;
    el.studyGuessBtn.classList.remove('primary-btn');
    savedStudyContext = null;
    lastEval = null;
    mode = 'study';
    selectedSq = -1;
    el.studyItemTitle.textContent = Classics.localized(item.title, activeLang);
    el.studyItemSummary.textContent = Classics.localized(item.summary, activeLang);
    el.studyDialog.close();
    renderAll();
  }

  function stopStudyAuto() {
    if (studyPlayTimer) { clearInterval(studyPlayTimer); studyPlayTimer = null; }
    el.studyPlayBtn.textContent = t('studyPlay');
  }

  // ---------------- Setup Palette ----------------
  function buildSetupPalette() {
    el.setupPalette.replaceChildren();
    const pieces = [7, 6, 5, 4, 3, 2, 1, -7, -6, -5, -4, -3, -2, -1, E.HIDDEN_MARK];
    for (const p of pieces) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-btn ' + (p === E.HIDDEN_MARK ? '' : p > 0 ? 'red' : 'black') + (setupBrush === p ? ' selected' : '');
      btn.textContent = p === E.HIDDEN_MARK ? '?' : E.pieceLabel(p);
      btn.addEventListener('click', () => {
        setupBrush = p;
        buildSetupPalette();
      });
      el.setupPalette.appendChild(btn);
    }
  }

  // ---------------- P2P Online & Spectator Zero-Leak ----------------
  function broadcastSpectators() {
    if (!pvpSession || pvpRole !== 'host') return;
    // STRICT ZERO-LEAK: spectators only receive public snapshot!
    pvpSession.broadcastSpectators({
      type: 'dc_spectate_snapshot',
      snapshot: E.buildSpectatorSnapshot(state)
    });
  }

  function closePvp() {
    if (pvpSession) { pvpSession.close(); pvpSession = null; }
    pvpProto = null;
    pvpRole = null;
    pvpRoomCode = '';
    pvpMyColor = null;
    pvpPendingRequest = null;
    el.pvpConsentBanner.hidden = true;
  }

  function startPvpSession(role, code) {
    if (!PvP) return;
    closePvp();
    pvpRole = role;
    pvpRoomCode = PvP.sanitizeRoomCode(code) || PvP.generateRoomCode();
    const matchId = E.randomHex(8);
    el.pvpRoomBadge.textContent = '#' + pvpRoomCode;
    el.pvpDialogStatus.textContent = t('pvpWaiting');

    const cb = {
      onStatus: (st, detail) => {
        if (st === 'waiting') {
          el.pvpDialogStatus.textContent = t('pvpWaiting') + ' (#' + pvpRoomCode + ')';
        } else if (st === 'connected') {
          if (role === 'spectator') {
            mode = 'spectate';
            el.pvpDialog.close();
            renderAll();
            return;
          }
          mode = 'online';
          pvpProto = PvP.createDarkChessProtocol(pvpRoomCode, matchId, role, E);
          if (role === 'host') {
            const commitPkt = pvpProto.beginRound(1);
            pvpSession.send({ type: 'dc_hello', matchId, rules, assistMode, commitPkt });
          }
          el.pvpDialogStatus.textContent = t('pvpConnected');
          el.pvpDialog.close();
          renderAll();
        } else if (st === 'disconnected') {
          showToast(navigator.onLine ? t('pvpDisconnectedPeer') : t('pvpDisconnectedSelf'));
        }
      },
      onMessage: msg => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'dc_spectate_snapshot' && role === 'spectator' && msg.snapshot) {
          const snap = msg.snapshot;
          const b = new Int8Array(E.SIZE);
          const h = new Uint8Array(E.SIZE);
          for (let i = 0; i < E.SIZE; i++) {
            if (snap.publicBoard[i] === E.HIDDEN_MARK) h[i] = 1;
            else b[i] = snap.publicBoard[i];
          }
          state = E.createInitialState({
            board: b, hidden: h, turn: snap.turn, firstColor: snap.firstColor,
            chainSquare: snap.chainSquare, noProgressPly: snap.noProgressPly,
            rules: snap.rules, captured: snap.captured
          });
          state.status = snap.status;
          state.reason = snap.reason;
          renderAll();
          return;
        }
        if (msg.type === 'dc_hello' && role === 'guest') {
          rules = E.normalizeRules(msg.rules);
          syncControlsFromRules();
          assistMode = msg.assistMode || 'off';
          el.optAssistMode.value = assistMode;
          pvpProto = PvP.createDarkChessProtocol(pvpRoomCode, msg.matchId, 'guest', E);
          const myCommitPkt = pvpProto.beginRound(1);
          const rec = pvpProto.receiveCommit(msg.commitPkt);
          if (rec.ok) {
            pvpSession.send(myCommitPkt);
            pvpSession.send(rec.revealPacket);
          }
          return;
        }
        if (msg.type === 'dc_commit' && pvpProto) {
          const rec = pvpProto.receiveCommit(msg);
          if (rec.ok) pvpSession.send(rec.revealPacket);
          return;
        }
        if (msg.type === 'dc_reveal' && pvpProto) {
          const rec = pvpProto.receiveReveal(msg);
          if (rec.ok) {
            state = E.createInitialState({ board: rec.board, hidden: new Uint8Array(E.SIZE).fill(1), rules });
            pvpMyColor = null;
            selectedSq = -1;
            renderAll();
            showToast(t('pvpConnected'));
            broadcastSpectators();
          }
          return;
        }
        if (msg.type === 'dc_move' && pvpProto) {
          const v = pvpProto.validateMovePacket(msg);
          if (v.ok) commitMove(v.move, true);
          return;
        }
        if (msg.type === 'dc_resign') {
          E.resign(state, E.opposite(pvpMyColor || 'r'));
          renderAll();
          broadcastSpectators();
          return;
        }
        if (msg.type === 'dc_req') {
          pvpPendingRequest = msg.kind;
          el.pvpConsentText.textContent = msg.kind === 'draw' ? t('pvpOfferDraw') + '?' : t('pvpUndoReq') + '?';
          el.pvpConsentBanner.hidden = false;
          return;
        }
        if (msg.type === 'dc_req_reply') {
          el.pvpConsentBanner.hidden = true;
          if (msg.accept) {
            if (msg.kind === 'draw') E.agreeDraw(state);
            else if (msg.kind === 'undo') E.undoMove(state);
            renderAll();
            broadcastSpectators();
          }
        }
      },
      onSpectator: (ev, peerId) => {
        if (ev === 'join' && role === 'host') {
          pvpSession.sendToSpectator(peerId, {
            type: 'dc_spectate_snapshot',
            snapshot: E.buildSpectatorSnapshot(state)
          });
        }
      }
    };

    pvpSession = role === 'host'
      ? PvP.createRoom('dark-chess', pvpRoomCode, cb)
      : PvP.joinRoom('dark-chess', pvpRoomCode, cb);
  }

  // ---------------- Share & QR Dialog (R053) ----------------
  function getPublicBaseUrl() {
    return /^https?:$/.test(location.protocol)
      ? location.origin + location.pathname
      : DarkChessConfig.publicUrl;
  }

  function buildShareUrl() {
    const base = getPublicBaseUrl();
    if (mode === 'online' && pvpRoomCode) {
      return base + '?room=' + encodeURIComponent(pvpRoomCode);
    }
    const cur = displayedState();
    // Clean URL on untouched opening board; encode public position otherwise (never leaks hidden secrets)
    if (mode === 'solo' && cur.ply === 0 && state.history.length === 0) {
      return base;
    }
    const code = E.toBoardCode(cur, false);
    return base + '#pos=' + encodeURIComponent(code);
  }

  async function handleNativeShare() {
    const url = buildShareUrl();
    const shareData = { title: t('appTitle'), url };
    if (navigator.share && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyText(url, t('copiedUrl'));
  }

  function openShareDialog() {
    const url = buildShareUrl();
    if (el.shareUrlBox) {
      el.shareUrlBox.value = url;
      el.shareUrlBox.hidden = true;
    }
    el.shareQrBox.replaceChildren();
    if (typeof QrEncode === 'function') {
      try {
        const svgStr = QrEncode(url, 'svg', { ecc: 'medium', border: 2 });
        el.shareQrBox.innerHTML = svgStr;
      } catch {
        el.shareQrBox.textContent = url;
      }
    }
    el.shareCopyRoomBtn.hidden = !(mode === 'online' && pvpRoomCode);
    el.shareCopySpectateBtn.hidden = !(mode === 'online' && pvpRoomCode);
    el.shareDialog.showModal();
  }

  // ---------------- Event Wiring ----------------
  function syncControlsFromRules() {
    el.optCannonChain.checked = Boolean(rules.cannonChain);
    el.optDarkCapture.value = rules.darkCapture;
    el.optDrawLimit.value = String(rules.drawLimit);
    el.optForbidChase.checked = Boolean(rules.forbidChase);
  }

  function syncRulesFromControls() {
    rules = E.normalizeRules({
      cannonChain: el.optCannonChain.checked,
      darkCapture: el.optDarkCapture.value,
      drawLimit: Number(el.optDrawLimit.value),
      forbidChase: el.optForbidChase.checked
    });
    savePref('rules', rules);
    state.rules = { ...rules };
    renderAll();
  }

  function startNewGame(newMode) {
    disarmNewGame();
    clearAiTimer();
    stopStudyAuto();
    if (newMode && newMode !== 'online' && newMode !== 'spectate') closePvp();
    if (newMode) mode = newMode;
    savedStudyContext = null;
    humanColor = null;
    selectedSq = -1;
    viewPly = null;
    lastEval = null;
    state = E.createInitialState({ rules });
    renderAll();
    if (evalActive) runEvaluation();
  }

  function wireEvents() {
    const ver = typeof RELEASE !== 'undefined' ? RELEASE : 'v003';
    el.version.textContent = ver;
    const offlineLink = $('offline');
    if (offlineLink) offlineLink.setAttribute('download', DarkChessConfig.downloadPrefix + '-' + ver + '.html');

    // Sync initial control values
    syncControlsFromRules();
    el.optAssistMode.value = assistMode;
    el.optTheme.value = theme;
    el.evalStrengthSelect.value = evalStrength;

    // Error rescue bar actions
    if (el.errorReloadBtn) el.errorReloadBtn.addEventListener('click', () => {
      location.replace(location.href);
    });
    if (el.errorResetBtn) el.errorResetBtn.addEventListener('click', () => {
      resetSavedPrefs();
      location.replace(location.href);
    });
    if (el.errorDismissBtn) el.errorDismissBtn.addEventListener('click', () => {
      el.errorRescueBar.hidden = true;
    });

    // Click modal backdrop to close; Esc handled natively by <dialog>
    for (const dlg of document.querySelectorAll('dialog.modal-dialog')) {
      dlg.addEventListener('click', ev => {
        if (ev.target === dlg) dlg.close();
      });
    }

    // Unified shortcuts: '?' opens Help; Study mode supports ArrowLeft / ArrowRight / Space
    document.addEventListener('keydown', ev => {
      if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const tag = (ev.target && ev.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (ev.target && ev.target.isContentEditable)) return;
      const anyOpen = document.querySelector('dialog[open]');
      if (anyOpen) return;
      if (ev.key === '?') {
        ev.preventDefault();
        el.helpDialog.showModal();
        return;
      }
      if (mode === 'study' && studyStates.length > 0) {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          el.studyPrevBtn.click();
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          el.studyNextBtn.click();
        } else if (ev.key === ' ') {
          ev.preventDefault();
          el.studyPlayBtn.click();
        }
      }
    });

    el.levelSelect.addEventListener('change', () => {
      aiLevel = Number(el.levelSelect.value) || 3;
      savePref('level', aiLevel);
      if (evalActive) runEvaluation();
    });

    el.pvpRulesBtn.addEventListener('click', () => {
      showToast(formatRoomRulesSummary(), 3600);
    });

    el.language.addEventListener('change', () => {
      langPref = el.language.value;
      savePref('lang', langPref);
      applyLanguage();
    });

    el.quickShareBtn.addEventListener('click', openShareDialog);
    el.helpBtn.addEventListener('click', () => el.helpDialog.showModal());

    for (const btn of document.querySelectorAll('[data-close]')) {
      btn.addEventListener('click', () => $(btn.dataset.close)?.close());
    }

    el.undoBtn.addEventListener('click', () => {
      if (mode === 'online' && pvpSession) {
        pvpSession.send({ type: 'dc_req', kind: 'undo' });
        showToast(t('pvpUndoReq'));
        return;
      }
      clearAiTimer();
      viewPly = null;
      E.undoMove(state);
      if (mode === 'solo' && humanColor && state.turn !== humanColor && state.history.length > 0) {
        E.undoMove(state);
      }
      if (state.history.length === 0) humanColor = null;
      selectedSq = -1;
      renderAll();
      if (evalActive) runEvaluation();
    });

    el.redoBtn.addEventListener('click', () => {
      if (mode === 'online' || mode === 'spectate' || mode === 'setup' || mode === 'study') return;
      clearAiTimer();
      viewPly = null;
      E.redoMove(state);
      selectedSq = -1;
      renderAll();
      if (evalActive) runEvaluation();
    });

    el.swapBtn.addEventListener('click', () => {
      if (mode === 'solo') {
        if (state.turn === null) {
          // Let AI make the opening flip
          const pub = E.getPublicState(state);
          const res = AI.chooseMove(pub, aiLevel);
          if (res && res.move) {
            E.applyMove(state, res.move);
            humanColor = state.turn; // Human gets the opposite color of AI's first flip
            renderAll();
          }
        } else {
          humanColor = E.opposite(humanColor || state.turn);
          renderAll();
          maybeScheduleAi();
        }
      }
    });

    el.endChainBtn.addEventListener('click', () => {
      if (state.chainSquare >= 0) {
        commitMove({ type: 'end_chain', from: state.chainSquare, to: state.chainSquare }, false);
      }
    });

    el.resumeAiBtn.addEventListener('click', () => {
      if (isViewingHistory()) {
        state = E.stateAtPly(state, viewPly);
        viewPly = null;
        humanColor = E.opposite(state.turn || 'r');
        renderAll();
        maybeScheduleAi();
      }
    });

    el.backToStudyBtn.addEventListener('click', () => {
      if (savedStudyContext) {
        studyItem = savedStudyContext.item;
        studyStates = savedStudyContext.states;
        studyStep = savedStudyContext.step;
        savedStudyContext = null;
        mode = 'study';
        renderAll();
      }
    });

    el.evalBtn.addEventListener('click', () => {
      if (mode === 'setup' || mode === 'spectate') return;
      evalActive = !evalActive;
      syncEvalButton();
      if (evalActive) runEvaluation();
      else { el.evalPanel.hidden = true; lastEval = null; renderBoard(); }
    });

    el.evalStrengthSelect.addEventListener('change', () => {
      evalStrength = el.evalStrengthSelect.value;
      savePref('evalStrength', evalStrength);
      if (evalActive) runEvaluation();
    });

    el.newGameBtn.addEventListener('click', () => {
      const needsConfirm = state.ply > 0 || mode === 'online' || mode === 'study' || mode === 'setup';
      if (needsConfirm && !newGameArmed) {
        newGameArmed = true;
        el.newGameBtn.classList.add('confirm-danger');
        const lbl = el.newGameBtn.querySelector('[data-text]');
        if (lbl) lbl.textContent = t('newGameConfirm');
        showToast(mode === 'online' ? t('newGameConfirmOnlineToast') : t('newGameConfirmToast'), 2600);
        if (newGameArmTimer) clearTimeout(newGameArmTimer);
        newGameArmTimer = setTimeout(disarmNewGame, 3500);
        return;
      }
      disarmNewGame();
      startNewGame(mode === 'local' ? 'local' : 'solo');
    });
    el.modeMenuBtn.addEventListener('click', () => el.modeDialog.showModal());

    // Modes dialog
    $('chooseSoloBtn').addEventListener('click', () => { el.modeDialog.close(); startNewGame('solo'); });
    $('chooseLocalBtn').addEventListener('click', () => { el.modeDialog.close(); startNewGame('local'); });
    $('chooseOnlineBtn').addEventListener('click', () => { el.modeDialog.close(); el.pvpDialog.showModal(); });
    $('chooseStudyBtn').addEventListener('click', () => {
      el.modeDialog.close();
      renderStudyList();
      el.studyDialog.showModal();
    });
    $('chooseSetupBtn').addEventListener('click', () => {
      el.modeDialog.close();
      stopStudyAuto();
      setupBoard = Int8Array.from(state.board);
      setupHidden = Uint8Array.from(state.hidden);
      el.setupTurnSelect.value = state.turn || 'r';
      mode = 'setup';
      buildSetupPalette();
      renderAll();
    });
    $('chooseIoBtn').addEventListener('click', () => {
      el.modeDialog.close();
      el.ioTextarea.value = E.exportRecord(displayedState(), false);
      el.ioDialog.showModal();
    });

    // Rules & theme options
    for (const ctrl of [el.optCannonChain, el.optDarkCapture, el.optDrawLimit, el.optForbidChase]) {
      ctrl.addEventListener('change', syncRulesFromControls);
    }
    el.optAssistMode.addEventListener('change', () => {
      assistMode = el.optAssistMode.value;
      savePref('assist', assistMode);
      if (evalActive) runEvaluation();
    });
    el.optTheme.addEventListener('change', () => {
      theme = el.optTheme.value;
      savePref('theme', theme);
      renderAll();
    });

    // Study controls
    el.studySearchInput.addEventListener('input', renderStudyList);
    for (const btn of document.querySelectorAll('.cat-btn')) {
      btn.addEventListener('click', () => {
        studyCat = btn.dataset.cat;
        for (const b of document.querySelectorAll('.cat-btn')) b.classList.toggle('active', b === btn);
        renderStudyList();
      });
    }
    function refreshStudyStep() {
      lastEval = null;
      selectedSq = -1;
      renderAll();
      if (evalActive) runEvaluation();
    }
    el.studyFirstBtn.addEventListener('click', () => { stopStudyAuto(); studyStep = 0; refreshStudyStep(); });
    el.studyPrevBtn.addEventListener('click', () => { stopStudyAuto(); if (studyStep > 0) studyStep--; refreshStudyStep(); });
    el.studyNextBtn.addEventListener('click', () => { stopStudyAuto(); if (studyStep < studyStates.length - 1) studyStep++; refreshStudyStep(); });
    el.studyPlayBtn.addEventListener('click', () => {
      if (studyPlayTimer) { stopStudyAuto(); return; }
      el.studyPlayBtn.textContent = t('studyPause');
      studyPlayTimer = setInterval(() => {
        if (studyStep < studyStates.length - 1) { studyStep++; refreshStudyStep(); }
        else stopStudyAuto();
      }, 950);
    });
    el.studyGuessBtn.addEventListener('click', () => {
      studyGuessMode = !studyGuessMode;
      el.studyGuessBtn.classList.toggle('primary-btn', studyGuessMode);
    });
    el.studyTakeoverBtn.addEventListener('click', () => {
      stopStudyAuto();
      savedStudyContext = { item: studyItem, states: studyStates, step: studyStep };
      state = E.cloneState(studyStates[studyStep]);
      mode = 'solo';
      humanColor = state.turn || 'r';
      renderAll();
    });

    // Setup controls
    el.setupClearBtn.addEventListener('click', () => {
      setupBoard.fill(0);
      setupHidden.fill(0);
      renderAll();
    });
    el.setupHiddenBtn.addEventListener('click', () => {
      setupBoard = E.shuffleDeck();
      setupHidden.fill(1);
      el.setupTurnSelect.value = '';
      renderAll();
    });
    el.setupShareBtn.addEventListener('click', openShareDialog);
    el.setupApplyBtn.addEventListener('click', () => {
      state = E.createInitialState({
        board: setupBoard,
        hidden: setupHidden,
        turn: el.setupTurnSelect.value || null,
        rules
      });
      mode = 'solo';
      humanColor = state.turn;
      selectedSq = -1;
      renderAll();
    });

    // Save / Load Record (#ioDialog)
    el.ioCopyRecordBtn.addEventListener('click', () => {
      const rec = E.exportRecord(displayedState(), state.status !== 'playing');
      el.ioTextarea.value = rec;
      copyText(rec, t('copied'));
    });
    el.ioCopyPublicCodeBtn.addEventListener('click', () => {
      const code = E.toBoardCode(displayedState(), false);
      el.ioTextarea.value = code;
      copyText(code, t('copied'));
    });
    el.ioDownloadTxtBtn.addEventListener('click', () => {
      const rec = E.exportRecord(displayedState(), state.status !== 'playing');
      const blob = new Blob([rec], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', url);
      a.download = 'dark-chess-record.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(t('downloaded'));
    });
    el.ioImportBtn.addEventListener('click', () => {
      const parsed = E.importRecord(el.ioTextarea.value);
      if (!parsed) {
        showToast(t('ioImportError'));
        return;
      }
      state = parsed.state;
      rules = E.normalizeRules(state.rules);
      savePref('rules', rules);
      syncControlsFromRules();
      mode = 'solo';
      humanColor = state.turn;
      viewPly = null;
      selectedSq = -1;
      el.ioDialog.close();
      renderAll();
      showToast(t('ioImported'));
    });

    // P2P controls
    el.pvpCreateBtn.addEventListener('click', () => { if (PvP) startPvpSession('host', PvP.generateRoomCode()); });
    el.pvpJoinBtn.addEventListener('click', () => { if (PvP) startPvpSession('guest', el.pvpCodeInput.value); });
    el.pvpSpectateBtn.addEventListener('click', () => { if (PvP) startPvpSession('spectator', el.pvpCodeInput.value); });
    el.pvpOfferDrawBtn.addEventListener('click', () => {
      if (pvpSession) pvpSession.send({ type: 'dc_req', kind: 'draw' });
    });
    el.pvpResignBtn.addEventListener('click', () => {
      if (pvpSession) pvpSession.send({ type: 'dc_resign' });
      E.resign(state, pvpMyColor || state.turn || 'r');
      renderAll();
      broadcastSpectators();
    });
    el.pvpLeaveBtn.addEventListener('click', () => startNewGame('solo'));
    el.pvpAcceptBtn.addEventListener('click', () => {
      const kind = pvpPendingRequest;
      el.pvpConsentBanner.hidden = true;
      pvpPendingRequest = null;
      if (pvpSession && kind) {
        pvpSession.send({ type: 'dc_req_reply', kind, accept: true });
        if (kind === 'draw') E.agreeDraw(state);
        else if (kind === 'undo') E.undoMove(state);
        renderAll();
        broadcastSpectators();
      }
    });
    el.pvpDeclineBtn.addEventListener('click', () => {
      const kind = pvpPendingRequest;
      el.pvpConsentBanner.hidden = true;
      pvpPendingRequest = null;
      if (pvpSession && kind) pvpSession.send({ type: 'dc_req_reply', kind, accept: false });
    });

    // Share dialog buttons
    if (el.shareNativeBtn) el.shareNativeBtn.addEventListener('click', handleNativeShare);
    el.shareCopyLinkBtn.addEventListener('click', () => copyText(buildShareUrl(), t('copiedUrl')));
    el.shareCopyCodeBtn.addEventListener('click', () => copyText(E.toBoardCode(displayedState(), false), t('copied')));
    el.shareCopyRoomBtn.addEventListener('click', () => {
      const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : DarkChessConfig.publicUrl;
      copyText(base + '?room=' + encodeURIComponent(pvpRoomCode), t('copiedUrl'));
    });
    el.shareCopySpectateBtn.addEventListener('click', () => {
      const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : DarkChessConfig.publicUrl;
      copyText(base + '?spectate=' + encodeURIComponent(pvpRoomCode), t('copiedUrl'));
    });

    // Handle URL parameters (?room=, ?spectate=, #pos=)
    const params = new URLSearchParams(location.search);
    if (params.get('room')) {
      el.pvpCodeInput.value = params.get('room');
      startPvpSession('guest', params.get('room'));
    } else if (params.get('spectate')) {
      el.pvpCodeInput.value = params.get('spectate');
      startPvpSession('spectator', params.get('spectate'));
    } else if (location.hash.startsWith('#pos=')) {
      const code = decodeURIComponent(location.hash.slice(5));
      const parsed = E.fromBoardCode(code);
      if (parsed) {
        state = parsed;
        humanColor = state.turn;
      }
    }
  }

  wireEvents();
  applyLanguage();
})();
