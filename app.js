(() => {
  "use strict";

  const STORAGE_CURRENT_KEY = "marathon_test_v1_current";
  const STORAGE_HISTORY_KEY = "marathon_test_v1_history";
  const STORAGE_PREFS_KEY = "marathon_test_v1_prefs";
  const MAX_HISTORY_ATTEMPTS = 5;
  const DONUT_CIRCUMFERENCE = 2 * Math.PI * 50;
  const VALID_MODES = new Set(["marathon", "blocks", "exam"]);

  let dataset = null;
  let blocksById = new Map();
  let questionsById = new Map();

  let prefs = {
    selectedMode: "marathon", // "marathon" | "blocks" | "exam"
    selectedBlockIds: [],
    examCount: 15,
    examUseAllBlocks: true
  };

  let state = {
    mode: "marathon",  // "marathon" | "blocks" | "exam"
    blockIds: [],      // block IDs scoped to current attempt
    currentIndex: 0,
    answers: {},       // { [questionId]: selectedOriginalOptionIndex }
    skipped: [],       // [questionId, ...]
    questionOrder: [], // [questionId, ...] shuffled question order for current attempt
    optionOrders: {},  // { [questionId]: [origIdx, ...] } shuffled display order
    elapsedMs: 0,
    completed: false,
    completedAttemptId: null
  };

  let history = [];   // Up to 5 newest full completed attempts
  let activeView = "loading"; // "loading" | "quiz" | "results" | "history"
  let reviewFilter = "all";   // "all" | "wrong" | "correct"
  let reviewBlockId = "all";  // "all" | number string

  let timerInterval = null;
  let lastTickAt = null;
  let confirmCallback = null;

  // DOM references
  const el = {
    headerSubtitle: document.getElementById("headerSubtitle"),
    topbarStats: document.getElementById("topbarStats"),
    statCorrectPill: document.getElementById("statCorrectPill"),
    statWrongPill: document.getElementById("statWrongPill"),
    statAnsweredPill: document.getElementById("statAnsweredPill"),
    statCorrect: document.getElementById("statCorrect"),
    statWrong: document.getElementById("statWrong"),
    statAnswered: document.getElementById("statAnswered"),
    statSkipped: document.getElementById("statSkipped"),
    timerDisplay: document.getElementById("timerDisplay"),
    overallProgressFill: document.getElementById("overallProgressFill"),
    historyCountBadge: document.getElementById("historyCountBadge"),

    btnBrandHome: document.getElementById("btnBrandHome"),
    btnToggleHistory: document.getElementById("btnToggleHistory"),
    btnToggleHistoryLabel: document.getElementById("btnToggleHistoryLabel"),
    btnResetAttempt: document.getElementById("btnResetAttempt"),

    loadingView: document.getElementById("loadingView"),
    loadingMessage: document.getElementById("loadingMessage"),
    quizView: document.getElementById("quizView"),
    resultsView: document.getElementById("resultsView"),
    historyView: document.getElementById("historyView"),

    questionBlockTag: document.getElementById("questionBlockTag"),
    questionCounter: document.getElementById("questionCounter"),
    questionSourceNumber: document.getElementById("questionSourceNumber"),
    questionText: document.getElementById("questionText"),
    optionsList: document.getElementById("optionsList"),
    feedbackBanner: document.getElementById("feedbackBanner"),

    btnPrev: document.getElementById("btnPrev"),
    btnSkip: document.getElementById("btnSkip"),
    btnNext: document.getElementById("btnNext"),
    btnFinish: document.getElementById("btnFinish"),

    skippedHintBar: document.getElementById("skippedHintBar"),
    skippedHintText: document.getElementById("skippedHintText"),
    btnJumpSkipped: document.getElementById("btnJumpSkipped"),

    sidebarProgressText: document.getElementById("sidebarProgressText"),
    desktopPalette: document.getElementById("desktopPalette"),
    btnSidebarJumpSkipped: document.getElementById("btnSidebarJumpSkipped"),
    btnSidebarFinish: document.getElementById("btnSidebarFinish"),

    mobileNavStrip: document.getElementById("mobileNavStrip"),
    mobileAnsweredCount: document.getElementById("mobileAnsweredCount"),
    btnOpenMobileGrid: document.getElementById("btnOpenMobileGrid"),
    mobileBottomBar: document.getElementById("mobileBottomBar"),
    btnPrevMob: document.getElementById("btnPrevMob"),
    btnSkipMob: document.getElementById("btnSkipMob"),
    btnNextMob: document.getElementById("btnNextMob"),
    btnFinishMob: document.getElementById("btnFinishMob"),

    mobileGridModal: document.getElementById("mobileGridModal"),
    btnCloseMobileGrid: document.getElementById("btnCloseMobileGrid"),
    mobilePalette: document.getElementById("mobilePalette"),

    donutWrong: document.getElementById("donutWrong"),
    donutCorrect: document.getElementById("donutCorrect"),
    resultPercentMain: document.getElementById("resultPercentMain"),
    resultsSubtitle: document.getElementById("resultsSubtitle"),
    resCorrectVal: document.getElementById("resCorrectVal"),
    resCorrectPct: document.getElementById("resCorrectPct"),
    resWrongVal: document.getElementById("resWrongVal"),
    resWrongPct: document.getElementById("resWrongPct"),
    resTimeVal: document.getElementById("resTimeVal"),
    resTotalSub: document.getElementById("resTotalSub"),

    btnRestartFromResults: document.getElementById("btnRestartFromResults"),
    btnScrollToReview: document.getElementById("btnScrollToReview"),
    resultsAnalyticsGrid: document.getElementById("resultsAnalyticsGrid"),
    resultsMistakesCard: document.getElementById("resultsMistakesCard"),
    blockStatsList: document.getElementById("blockStatsList"),
    btnClearHistoryResults: document.getElementById("btnClearHistoryResults"),
    resultsAttemptsStrip: document.getElementById("resultsAttemptsStrip"),
    resultsMistakesChart: document.getElementById("resultsMistakesChart"),

    reviewSection: document.getElementById("reviewSection"),
    reviewCountHint: document.getElementById("reviewCountHint"),
    reviewBlockSelect: document.getElementById("reviewBlockSelect"),
    reviewList: document.getElementById("reviewList"),

    homeMetaTag: document.getElementById("homeMetaTag"),
    homeTitle: document.getElementById("homeTitle"),
    homeAttemptBanner: document.getElementById("homeAttemptBanner"),
    modeNoteMarathon: document.getElementById("modeNoteMarathon"),
    modeConfigBlocks: document.getElementById("modeConfigBlocks"),
    modeConfigExam: document.getElementById("modeConfigExam"),
    btnSelectAllBlocks: document.getElementById("btnSelectAllBlocks"),
    btnClearBlocks: document.getElementById("btnClearBlocks"),
    selectedBlocksSummary: document.getElementById("selectedBlocksSummary"),
    examCountInput: document.getElementById("examCountInput"),
    examAllBlocksCheck: document.getElementById("examAllBlocksCheck"),
    btnHomeStart: document.getElementById("btnHomeStart"),
    btnHomeResume: document.getElementById("btnHomeResume"),
    btnHomeReview: document.getElementById("btnHomeReview"),
    btnHomeRestart: document.getElementById("btnHomeRestart"),
    homeBlocksTitle: document.getElementById("homeBlocksTitle"),
    homeBlocksHint: document.getElementById("homeBlocksHint"),
    homeBlocksPreview: document.getElementById("homeBlocksPreview"),
    btnClearHistoryPanel: document.getElementById("btnClearHistoryPanel"),
    historyAttemptsStrip: document.getElementById("historyAttemptsStrip"),
    historyMistakesChart: document.getElementById("historyMistakesChart"),

    confirmModal: document.getElementById("confirmModal"),
    confirmTitle: document.getElementById("confirmTitle"),
    confirmMessage: document.getElementById("confirmMessage"),
    btnConfirmCancel: document.getElementById("btnConfirmCancel"),
    btnConfirmOk: document.getElementById("btnConfirmOk")
  };

  /* -------------------- Utilities -------------------- */

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDuration(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (hours > 0) {
      return `${hours}:${pad(minutes)}:${pad(seconds)}`;
    }
    return `${pad(minutes)}:${pad(seconds)}`;
  }

  function formatPercent(count, total) {
    if (!total) return "0%";
    const val = (count / total) * 100;
    return `${Number.isInteger(val) ? val : val.toFixed(1).replace(".", ",")}%`;
  }

  function formatDateShort(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleString("ru-RU", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return "";
    }
  }

  function pluralize(n, one, few, many) {
    const mod10 = n % 10;
    const mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  /* -------------------- Storage -------------------- */

  function loadFromStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed ?? fallback;
    } catch {
      return fallback;
    }
  }

  function saveCurrentState() {
    try {
      localStorage.setItem(STORAGE_CURRENT_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota/storage errors
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore quota/storage errors
    }
  }

  function createShuffledOrder(length) {
    const order = Array.from({ length }, (_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    return order;
  }

  function isValidPermutation(arr, length) {
    if (!Array.isArray(arr) || arr.length !== length) return false;
    const seen = new Set();
    for (const val of arr) {
      if (!Number.isInteger(val) || val < 0 || val >= length || seen.has(val)) {
        return false;
      }
      seen.add(val);
    }
    return seen.size === length;
  }

  function isExamMode() {
    return state.mode === "exam";
  }

  function getModeLabel(mode) {
    if (mode === "blocks") return "По блокам ДЕ";
    if (mode === "exam") return "Реальный тест";
    return "Марафон";
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function generateQuestionOrder(ids) {
    const source = Array.isArray(ids) ? ids : dataset.questions.map((q) => q.id);
    return shuffleArray(source);
  }

  function isValidQuestionOrder(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return false;
    const seen = new Set();
    for (const val of arr) {
      if (!questionsById.has(val) || seen.has(val)) return false;
      seen.add(val);
    }
    return seen.size === arr.length;
  }

  function getOrderedQuestions() {
    if (!isValidQuestionOrder(state.questionOrder)) {
      state.questionOrder = generateQuestionOrder();
      state.mode = "marathon";
      state.blockIds = dataset.blocks.map((b) => b.id);
    }
    return state.questionOrder.map((id) => questionsById.get(id));
  }

  function getActiveBlocks() {
    const present = new Set(getOrderedQuestions().map((q) => q.blockId));
    return dataset.blocks.filter((b) => present.has(b.id));
  }

  function getQuestionIndexById(qId) {
    if (!isValidQuestionOrder(state.questionOrder)) {
      state.questionOrder = generateQuestionOrder();
    }
    return state.questionOrder.indexOf(qId);
  }

  function generateOptionOrdersForIds(ids) {
    const orders = {};
    for (const id of ids) {
      const q = questionsById.get(id);
      if (q) orders[id] = createShuffledOrder(q.options.length);
    }
    return orders;
  }

  function getOptionOrder(q) {
    const existing = state.optionOrders && state.optionOrders[q.id];
    if (isValidPermutation(existing, q.options.length)) {
      return existing;
    }
    if (!state.optionOrders || typeof state.optionOrders !== "object") {
      state.optionOrders = {};
    }
    const created = createShuffledOrder(q.options.length);
    state.optionOrders[q.id] = created;
    return created;
  }

  function getSelectedBlockIdsOrAll(ids) {
    const valid = ids.filter((id) => blocksById.has(id));
    return valid.length ? valid : [];
  }

  function getQuestionsForBlocks(blockIds) {
    const set = new Set(blockIds);
    return dataset.questions.filter((q) => set.has(q.blockId)).map((q) => q.id);
  }

  function getExamPoolIds() {
    if (prefs.examUseAllBlocks) {
      return dataset.questions.map((q) => q.id);
    }
    return getQuestionsForBlocks(prefs.selectedBlockIds);
  }

  function getClampedExamCount() {
    const poolLen = getExamPoolIds().length;
    if (poolLen === 0) return 0;
    const raw = Number.isFinite(prefs.examCount) ? Math.round(prefs.examCount) : 15;
    return Math.max(1, Math.min(poolLen, raw));
  }

  function savePrefs() {
    try {
      localStorage.setItem(STORAGE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }

  function sanitizeLoadedPrefs(raw) {
    const allBlockIds = dataset.blocks.map((b) => b.id);
    const clean = {
      selectedMode: "marathon",
      selectedBlockIds: allBlockIds.slice(),
      examCount: Math.min(15, dataset.questions.length),
      examUseAllBlocks: true
    };
    if (!raw || typeof raw !== "object") return clean;

    if (VALID_MODES.has(raw.selectedMode)) {
      clean.selectedMode = raw.selectedMode;
    }
    if (Array.isArray(raw.selectedBlockIds)) {
      const seen = new Set();
      const valid = [];
      for (const id of raw.selectedBlockIds) {
        const n = Number(id);
        if (blocksById.has(n) && !seen.has(n)) {
          seen.add(n);
          valid.push(n);
        }
      }
      clean.selectedBlockIds = valid;
    }
    if (typeof raw.examCount === "number" && Number.isFinite(raw.examCount)) {
      clean.examCount = Math.max(1, Math.min(dataset.questions.length, Math.round(raw.examCount)));
    }
    if (typeof raw.examUseAllBlocks === "boolean") {
      clean.examUseAllBlocks = raw.examUseAllBlocks;
    }
    return clean;
  }

  function sanitizeLoadedState(raw) {
    const allBlockIds = dataset.blocks.map((b) => b.id);
    const clean = {
      mode: "marathon",
      blockIds: allBlockIds.slice(),
      currentIndex: 0,
      answers: {},
      skipped: [],
      questionOrder: [],
      optionOrders: {},
      elapsedMs: 0,
      completed: false,
      completedAttemptId: null
    };
    const needsSave = !raw || typeof raw !== "object" || !raw.optionOrders || typeof raw.optionOrders !== "object" || !Array.isArray(raw.questionOrder) || !VALID_MODES.has(raw.mode);
    let generatedAny = false;

    if (!raw || typeof raw !== "object") {
      clean.questionOrder = generateQuestionOrder();
      clean.optionOrders = generateOptionOrdersForIds(clean.questionOrder);
      return { clean, needsSave: true };
    }

    if (VALID_MODES.has(raw.mode)) {
      clean.mode = raw.mode;
    }

    if (isValidQuestionOrder(raw.questionOrder)) {
      clean.questionOrder = raw.questionOrder;
    } else {
      clean.mode = "marathon";
      clean.questionOrder = generateQuestionOrder();
      generatedAny = true;
    }

    if (Array.isArray(raw.blockIds)) {
      const validBlockIds = raw.blockIds.map(Number).filter((id) => blocksById.has(id));
      clean.blockIds = validBlockIds.length ? validBlockIds : allBlockIds.slice();
    } else {
      const present = new Set(clean.questionOrder.map((id) => questionsById.get(id).blockId));
      clean.blockIds = dataset.blocks.filter((b) => present.has(b.id)).map((b) => b.id);
    }

    const activeIdSet = new Set(clean.questionOrder);
    const total = clean.questionOrder.length;
    if (Number.isInteger(raw.currentIndex) && raw.currentIndex >= 0 && raw.currentIndex < total) {
      clean.currentIndex = raw.currentIndex;
    }

    if (raw.answers && typeof raw.answers === "object") {
      for (const [idStr, optIdx] of Object.entries(raw.answers)) {
        const qId = Number(idStr);
        const q = questionsById.get(qId);
        if (activeIdSet.has(qId) && q && Number.isInteger(optIdx) && optIdx >= 0 && optIdx < q.options.length) {
          clean.answers[q.id] = optIdx;
        }
      }
    }

    if (Array.isArray(raw.skipped)) {
      const seen = new Set();
      for (const idVal of raw.skipped) {
        const id = Number(idVal);
        if (activeIdSet.has(id) && clean.answers[id] === undefined && !seen.has(id)) {
          seen.add(id);
          clean.skipped.push(id);
        }
      }
    }

    for (const qId of clean.questionOrder) {
      const q = questionsById.get(qId);
      const rawOrder = raw.optionOrders && raw.optionOrders[q.id];
      if (isValidPermutation(rawOrder, q.options.length)) {
        clean.optionOrders[q.id] = rawOrder;
      } else {
        clean.optionOrders[q.id] = createShuffledOrder(q.options.length);
        generatedAny = true;
      }
    }

    if (typeof raw.elapsedMs === "number" && Number.isFinite(raw.elapsedMs) && raw.elapsedMs >= 0) {
      clean.elapsedMs = raw.elapsedMs;
    }

    const answeredCount = Object.keys(clean.answers).length;
    if (raw.completed === true && (answeredCount === total || clean.mode === "exam")) {
      clean.completed = true;
      clean.completedAttemptId = typeof raw.completedAttemptId === "string" ? raw.completedAttemptId : null;
    }

    return { clean, needsSave: needsSave || generatedAny };
  }

  function sanitizeLoadedHistory(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item === "object" && Array.isArray(item.wrongQuestionIds))
      .slice(0, MAX_HISTORY_ATTEMPTS);
  }

  /* -------------------- Timer -------------------- */

  function syncTimerTick() {
    if (lastTickAt !== null && !state.completed && activeView === "quiz" && !document.hidden) {
      const now = Date.now();
      const delta = now - lastTickAt;
      if (delta > 0 && delta < 60000) {
        state.elapsedMs += delta;
      }
      lastTickAt = now;
    } else {
      lastTickAt = null;
    }
    el.timerDisplay.textContent = formatDuration(state.elapsedMs);
  }

  function startTimer() {
    stopTimer();
    if (state.completed || activeView !== "quiz" || document.hidden) return;
    lastTickAt = Date.now();
    timerInterval = window.setInterval(() => {
      syncTimerTick();
    }, 1000);
  }

  function stopTimer() {
    if (lastTickAt !== null) {
      const now = Date.now();
      const delta = now - lastTickAt;
      if (delta > 0 && delta < 60000 && !state.completed && activeView === "quiz") {
        state.elapsedMs += delta;
      }
      lastTickAt = null;
    }
    if (timerInterval !== null) {
      window.clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  /* -------------------- Derived Stats -------------------- */

  function getProgressStats() {
    const ordered = getOrderedQuestions();
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    const total = ordered.length;

    for (const q of ordered) {
      const selected = state.answers[q.id];
      if (selected === undefined) {
        unanswered++;
        continue;
      }
      if (selected === q.correctIndex) correct++;
      else wrong++;
    }

    const answered = correct + wrong;
    const skipped = state.skipped.filter((id) => state.answers[id] === undefined && state.questionOrder.includes(id)).length;
    const remaining = total - answered;
    return { total, correct, wrong, unanswered, answered, skipped, remaining };
  }

  function getBlockStats() {
    const ordered = getOrderedQuestions();
    return getActiveBlocks().map((block) => {
      const qs = ordered.filter((q) => q.blockId === block.id);
      let correct = 0;
      let wrong = 0;
      let unanswered = 0;
      for (const q of qs) {
        const selected = state.answers[q.id];
        if (selected === undefined) {
          unanswered++;
          continue;
        }
        if (selected === q.correctIndex) correct++;
        else wrong++;
      }
      return {
        block,
        total: qs.length,
        correct,
        wrong,
        unanswered,
        pct: qs.length ? (correct / qs.length) * 100 : 0
      };
    });
  }

  function getFrequentMistakesMap() {
    const counts = new Map();
    for (const attempt of history) {
      const uniqueWrong = new Set(attempt.wrongQuestionIds || []);
      for (const qId of uniqueWrong) {
        if (!questionsById.has(qId)) continue;
        counts.set(qId, (counts.get(qId) || 0) + 1);
      }
    }
    return counts;
  }

  function getQuestionStatus(q) {
    const selected = state.answers[q.id];
    if (selected !== undefined) {
      if (isExamMode() && !state.completed) {
        return "answered";
      }
      return selected === q.correctIndex ? "correct" : "wrong";
    }
    if (state.skipped.includes(q.id)) {
      return "skipped";
    }
    return "empty";
  }

  /* -------------------- View Switching -------------------- */

  function setView(view) {
    if (view === "quiz") {
      syncTimerTick();
    } else {
      stopTimer();
      saveCurrentState();
    }

    activeView = view;
    el.loadingView.classList.toggle("hidden", view !== "loading");
    el.quizView.classList.toggle("hidden", view !== "quiz");
    el.resultsView.classList.toggle("hidden", view !== "results");
    el.historyView.classList.toggle("hidden", view !== "history");
    el.mobileBottomBar.classList.toggle("hidden", view !== "quiz");

    if (view === "quiz") {
      startTimer();
      renderQuiz();
    } else if (view === "results") {
      renderResults();
    } else if (view === "history") {
      renderHistoryPanel();
    }

    updateTopbar();
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function updateTopbar() {
    if (!dataset) return;
    const stats = getProgressStats();
    const hideGrades = isExamMode() && !state.completed;

    el.statCorrectPill.classList.toggle("hidden", hideGrades);
    el.statWrongPill.classList.toggle("hidden", hideGrades);
    el.statAnsweredPill.classList.toggle("hidden", !hideGrades);

    el.statCorrect.textContent = String(stats.correct);
    el.statWrong.textContent = String(stats.wrong);
    el.statAnswered.textContent = `${stats.answered}/${stats.total}`;
    el.statSkipped.textContent = String(stats.skipped);
    el.timerDisplay.textContent = formatDuration(state.elapsedMs);
    el.historyCountBadge.textContent = String(history.length);

    const pct = stats.total ? (stats.answered / stats.total) * 100 : 0;
    el.overallProgressFill.style.width = `${pct.toFixed(2)}%`;

    const modeName = getModeLabel(state.mode);
    el.headerSubtitle.textContent = activeView === "history"
      ? "Главная и статистика"
      : `${modeName}: ${stats.answered} из ${stats.total} отвечено`;

    const hasProgress = stats.answered > 0 || stats.skipped > 0 || state.elapsedMs > 0;
    const isOnHome = activeView === "history";
    el.btnToggleHistory.classList.toggle("hidden", isOnHome && !hasProgress && !state.completed);
    el.btnToggleHistoryLabel.textContent = isOnHome
      ? (state.completed ? "Разбор" : "К тесту")
      : "Статистика";
    el.btnResetAttempt.classList.toggle("hidden", !hasProgress || isOnHome);
  }

  /* -------------------- Quiz Rendering -------------------- */

  function syncLegendMode() {
    const examActive = isExamMode() && !state.completed;
    document.querySelectorAll(".legend-graded").forEach((node) => {
      node.classList.toggle("hidden", examActive);
    });
    document.querySelectorAll(".legend-exam").forEach((node) => {
      node.classList.toggle("hidden", !examActive);
    });
  }

  function buildPaletteContainers() {
    const total = getOrderedQuestions().length;

    const buildInto = (container) => {
      container.innerHTML = "";
      const grid = document.createElement("div");
      grid.className = "palette-grid is-flat";

      for (let idx = 0; idx < total; idx++) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "q-num-btn";
        btn.dataset.index = String(idx);
        btn.textContent = String(idx + 1);
        btn.addEventListener("click", () => {
          goToQuestion(idx);
          closeMobileGridModal();
        });
        grid.appendChild(btn);
      }

      container.appendChild(grid);
    };

    buildInto(el.desktopPalette);
    buildInto(el.mobilePalette);

    // Mobile horizontal quick strip
    el.mobileNavStrip.innerHTML = "";
    for (let idx = 0; idx < total; idx++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "q-num-btn";
      btn.dataset.index = String(idx);
      btn.textContent = String(idx + 1);
      btn.addEventListener("click", () => goToQuestion(idx));
      el.mobileNavStrip.appendChild(btn);
    }
  }

  function updatePalettes() {
    syncLegendMode();
    const stats = getProgressStats();
    const ordered = getOrderedQuestions();
    el.sidebarProgressText.textContent = `${stats.answered} / ${stats.total}`;
    el.mobileAnsweredCount.textContent = `${stats.answered}/${stats.total}`;

    const applyStatus = (btn) => {
      const idx = Number(btn.dataset.index);
      const q = ordered[idx];
      if (!q) return;
      const block = blocksById.get(q.blockId);
      const status = getQuestionStatus(q);
      btn.classList.remove("is-correct", "is-wrong", "is-answered", "is-skipped", "is-current");
      if (status !== "empty") btn.classList.add(`is-${status}`);
      if (idx === state.currentIndex) btn.classList.add("is-current");
      btn.title = `Вопрос ${idx + 1} (${block.code}, №${q.sourceNumber} в PDF)`;
    };

    el.desktopPalette.querySelectorAll(".q-num-btn").forEach(applyStatus);
    el.mobilePalette.querySelectorAll(".q-num-btn").forEach(applyStatus);
    el.mobileNavStrip.querySelectorAll(".q-num-btn").forEach(applyStatus);

    // Center active button inside mobile horizontal strip without scrolling the whole page
    const activeStripBtn = el.mobileNavStrip.querySelector(`.q-num-btn[data-index="${state.currentIndex}"]`);
    if (activeStripBtn && el.mobileNavStrip.clientWidth > 0) {
      const targetLeft = activeStripBtn.offsetLeft - (el.mobileNavStrip.clientWidth - activeStripBtn.offsetWidth) / 2;
      el.mobileNavStrip.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
    }

    // Skipped hints & finish buttons
    const hasSkipped = stats.skipped > 0;
    const allAnswered = stats.remaining === 0;
    const exam = isExamMode();

    el.btnSidebarJumpSkipped.classList.toggle("hidden", !hasSkipped);
    el.btnSidebarJumpSkipped.textContent = `К пропущенному (${stats.skipped})`;

    el.btnSidebarFinish.classList.toggle("hidden", !(allAnswered || exam));
    el.btnSidebarFinish.textContent = allAnswered ? "Показать результаты" : "Завершить тест";
    el.btnSidebarFinish.classList.toggle("btn-success", allAnswered);
    el.btnSidebarFinish.classList.toggle("btn-secondary", !allAnswered);

    if (hasSkipped && !allAnswered) {
      el.skippedHintBar.classList.remove("hidden");
      const word = pluralize(stats.skipped, "пропущенный вопрос", "пропущенных вопроса", "пропущенных вопросов");
      el.skippedHintText.textContent = `Осталось: ${stats.skipped} ${word} (выделены жёлтым)`;
    } else {
      el.skippedHintBar.classList.add("hidden");
    }
  }

  function renderQuiz() {
    const ordered = getOrderedQuestions();
    const total = ordered.length;
    const idx = state.currentIndex;
    const q = ordered[idx];
    const block = blocksById.get(q.blockId);
    const selected = state.answers[q.id];
    const isAnswered = selected !== undefined;
    const exam = isExamMode();
    const stats = getProgressStats();
    const allAnswered = stats.remaining === 0;

    el.questionBlockTag.textContent = `${block.code} · ${block.title}`;
    el.questionCounter.textContent = `Вопрос ${idx + 1} из ${total}`;
    el.questionSourceNumber.textContent = `В документе: №${q.sourceNumber}`;
    el.questionText.textContent = q.text;

    const optionOrder = getOptionOrder(q);
    el.optionsList.innerHTML = "";
    optionOrder.forEach((origIdx, displayIdx) => {
      const optText = q.options[origIdx];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";

      const keySpan = document.createElement("span");
      keySpan.className = "option-key";
      keySpan.textContent = String(displayIdx + 1);

      const contentSpan = document.createElement("span");
      contentSpan.className = "option-content";
      contentSpan.textContent = optText;

      if (exam) {
        if (origIdx === selected) {
          btn.classList.add("is-selected");
          const note = document.createElement("span");
          note.className = "option-note";
          note.textContent = "(выбрано)";
          contentSpan.appendChild(note);
        }
        btn.addEventListener("click", () => selectAnswer(origIdx));
      } else if (isAnswered) {
        btn.disabled = true;
        const isCorrectOption = origIdx === q.correctIndex;
        const isSelectedOption = origIdx === selected;

        if (isCorrectOption) {
          btn.classList.add("is-correct");
          const note = document.createElement("span");
          note.className = "option-note";
          note.textContent = "(правильный ответ)";
          contentSpan.appendChild(note);
        } else if (isSelectedOption) {
          btn.classList.add("is-wrong");
          const note = document.createElement("span");
          note.className = "option-note";
          note.textContent = "(ваш ответ — неверно)";
          contentSpan.appendChild(note);
        } else {
          btn.classList.add("is-muted");
        }
      } else {
        btn.addEventListener("click", () => selectAnswer(origIdx));
      }

      btn.appendChild(keySpan);
      btn.appendChild(contentSpan);
      el.optionsList.appendChild(btn);
    });

    if (isAnswered && !exam) {
      const isRight = selected === q.correctIndex;
      el.feedbackBanner.classList.remove("hidden", "is-correct", "is-wrong");
      el.feedbackBanner.classList.add(isRight ? "is-correct" : "is-wrong");
      el.feedbackBanner.textContent = isRight
        ? "Верно! Ответ зафиксирован."
        : "Неверно. Ответ зафиксирован — правильный вариант выделен зелёным.";
    } else {
      el.feedbackBanner.classList.add("hidden");
      el.feedbackBanner.textContent = "";
    }

    // Navigation buttons (desktop + mobile)
    const isFirst = idx === 0;
    const isLast = idx === total - 1;

    el.btnPrev.disabled = isFirst;
    el.btnPrevMob.disabled = isFirst;

    const skipDisabled = isAnswered;
    el.btnSkip.disabled = skipDisabled;
    el.btnSkipMob.disabled = skipDisabled;
    el.btnSkip.textContent = state.skipped.includes(q.id) && !isAnswered ? "Пропущен" : "Пропустить";
    el.btnSkipMob.textContent = state.skipped.includes(q.id) && !isAnswered ? "Пропущен" : "Пропустить";

    el.btnNext.classList.toggle("hidden", allAnswered && isLast);
    el.btnNextMob.classList.toggle("hidden", allAnswered && isLast);
    el.btnNext.disabled = isLast && !allAnswered;
    el.btnNextMob.disabled = isLast && !allAnswered;

    const showFinishBtn = allAnswered || (exam && isLast);
    el.btnFinish.classList.toggle("hidden", !showFinishBtn);
    el.btnFinishMob.classList.toggle("hidden", !showFinishBtn);
    el.btnFinish.textContent = allAnswered ? "Завершить и итоги" : "Завершить тест";
    el.btnFinishMob.textContent = allAnswered ? "Итоги" : "Завершить";

    updateTopbar();
    updatePalettes();
  }

  /* -------------------- Quiz Actions -------------------- */

  function goToQuestion(index) {
    const total = getOrderedQuestions().length;
    if (index < 0 || index >= total) return;
    state.currentIndex = index;
    saveCurrentState();
    renderQuiz();
  }

  function selectAnswer(origOptIdx) {
    const q = getOrderedQuestions()[state.currentIndex];
    if (!q) return;
    if (!isExamMode() && state.answers[q.id] !== undefined) return; // Lock answer in graded modes
    if (!Number.isInteger(origOptIdx) || origOptIdx < 0 || origOptIdx >= q.options.length) return;

    syncTimerTick();
    state.answers[q.id] = origOptIdx;
    state.skipped = state.skipped.filter((id) => id !== q.id);

    saveCurrentState();
    renderQuiz();
  }

  function findNextUnansweredIndex(fromIdx, excludeSkippedFirst = true) {
    const ordered = getOrderedQuestions();
    const total = ordered.length;
    if (excludeSkippedFirst) {
      for (let step = 1; step < total; step++) {
        const i = (fromIdx + step) % total;
        const q = ordered[i];
        if (state.answers[q.id] === undefined && !state.skipped.includes(q.id)) {
          return i;
        }
      }
    }
    for (let step = 1; step < total; step++) {
      const i = (fromIdx + step) % total;
      const q = ordered[i];
      if (state.answers[q.id] === undefined) {
        return i;
      }
    }
    return -1;
  }

  function skipCurrentQuestion() {
    const ordered = getOrderedQuestions();
    const q = ordered[state.currentIndex];
    if (!q) return;
    if (state.answers[q.id] !== undefined) {
      goNext();
      return;
    }

    syncTimerTick();
    if (!state.skipped.includes(q.id)) {
      state.skipped.push(q.id);
    }

    const nextIdx = findNextUnansweredIndex(state.currentIndex, true);
    if (nextIdx !== -1) {
      state.currentIndex = nextIdx;
    } else if (state.currentIndex < ordered.length - 1) {
      state.currentIndex += 1;
    }

    saveCurrentState();
    renderQuiz();
  }

  function jumpToFirstSkipped() {
    const idx = getOrderedQuestions().findIndex(
      (q) => state.answers[q.id] === undefined && state.skipped.includes(q.id)
    );
    if (idx !== -1) {
      goToQuestion(idx);
    }
  }

  function goPrev() {
    if (state.currentIndex > 0) {
      goToQuestion(state.currentIndex - 1);
    }
  }

  function goNext() {
    const total = getOrderedQuestions().length;
    if (state.currentIndex < total - 1) {
      goToQuestion(state.currentIndex + 1);
    }
  }

  function completeAttemptNow() {
    syncTimerTick();
    const stats = getProgressStats();

    // Save strictly full marathon attempts into the 5-attempt history
    if (!state.completed && state.mode === "marathon" && stats.total === dataset.questions.length && stats.remaining === 0) {
      const wrongQuestionIds = getOrderedQuestions()
        .filter((q) => state.answers[q.id] !== q.correctIndex)
        .map((q) => q.id);

      const blockStats = getBlockStats().map((bs) => ({
        blockId: bs.block.id,
        correct: bs.correct,
        wrong: bs.wrong,
        total: bs.total
      }));

      const attemptId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const record = {
        id: attemptId,
        completedAt: new Date().toISOString(),
        durationMs: Math.round(state.elapsedMs),
        correctCount: stats.correct,
        wrongCount: stats.wrong,
        total: stats.total,
        wrongQuestionIds,
        blockStats
      };

      history.unshift(record);
      if (history.length > MAX_HISTORY_ATTEMPTS) {
        history = history.slice(0, MAX_HISTORY_ATTEMPTS);
      }

      state.completedAttemptId = attemptId;
      saveHistory();
    }

    state.completed = true;
    saveCurrentState();

    reviewFilter = "all";
    reviewBlockId = "all";
    setView("results");
  }

  function finishAttempt() {
    const stats = getProgressStats();
    if (stats.remaining > 0) {
      if (isExamMode()) {
        openConfirmModal(
          "Завершить тест досрочно?",
          `Вы ответили не на все вопросы (осталось ${stats.remaining}). Неотвеченные вопросы будут засчитаны как неверные.`,
          "Завершить",
          completeAttemptNow
        );
        return;
      }
      const nextIdx = findNextUnansweredIndex(state.currentIndex, true);
      if (nextIdx !== -1) goToQuestion(nextIdx);
      return;
    }

    completeAttemptNow();
  }

  function startNewAttempt(mode, options = {}) {
    stopTimer();
    const targetMode = VALID_MODES.has(mode) ? mode : "marathon";
    let questionIds = [];
    let scopedBlockIds = [];

    if (targetMode === "blocks") {
      scopedBlockIds = getSelectedBlockIdsOrAll(options.blockIds || prefs.selectedBlockIds);
      if (scopedBlockIds.length === 0) return;
      questionIds = generateQuestionOrder(getQuestionsForBlocks(scopedBlockIds));
    } else if (targetMode === "exam") {
      const useAll = options.useAllBlocks !== undefined ? options.useAllBlocks : prefs.examUseAllBlocks;
      scopedBlockIds = useAll
        ? dataset.blocks.map((b) => b.id)
        : getSelectedBlockIdsOrAll(options.blockIds || prefs.selectedBlockIds);
      const pool = getQuestionsForBlocks(scopedBlockIds);
      if (pool.length === 0) return;
      const desired = options.count !== undefined ? options.count : prefs.examCount;
      const count = Math.max(1, Math.min(pool.length, Math.round(desired || 15)));
      questionIds = generateQuestionOrder(pool).slice(0, count);
    } else {
      scopedBlockIds = dataset.blocks.map((b) => b.id);
      questionIds = generateQuestionOrder();
    }

    state = {
      mode: targetMode,
      blockIds: scopedBlockIds,
      currentIndex: 0,
      answers: {},
      skipped: [],
      questionOrder: questionIds,
      optionOrders: generateOptionOrdersForIds(questionIds),
      elapsedMs: 0,
      completed: false,
      completedAttemptId: null
    };

    saveCurrentState();
    buildPaletteContainers();
    setView("quiz");
  }

  function resetCurrentAttempt() {
    if (state.mode === "blocks") {
      startNewAttempt("blocks", { blockIds: state.blockIds });
    } else if (state.mode === "exam") {
      startNewAttempt("exam", {
        useAllBlocks: state.blockIds.length === dataset.blocks.length,
        blockIds: state.blockIds,
        count: state.questionOrder.length
      });
    } else {
      startNewAttempt("marathon");
    }
  }

  function clearHistoryData() {
    history = [];
    saveHistory();
    updateTopbar();
    if (activeView === "results") {
      renderAttemptsAndMistakes(el.resultsAttemptsStrip, el.resultsMistakesChart, "review");
      renderReviewList();
    } else if (activeView === "history") {
      renderAttemptsAndMistakes(el.historyAttemptsStrip, el.historyMistakesChart, "quiz");
    }
  }

  /* -------------------- Results & History Rendering -------------------- */

  function renderResults() {
    const stats = getProgressStats();
    const totalErrors = stats.wrong + stats.unanswered;
    const correctLen = stats.total ? (stats.correct / stats.total) * DONUT_CIRCUMFERENCE : 0;
    const wrongLen = stats.total ? (totalErrors / stats.total) * DONUT_CIRCUMFERENCE : 0;

    el.donutCorrect.setAttribute("stroke-dasharray", `${correctLen.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`);
    el.donutCorrect.setAttribute("stroke-dashoffset", "0");

    el.donutWrong.setAttribute("stroke-dasharray", `${wrongLen.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`);
    el.donutWrong.setAttribute("stroke-dashoffset", `-${correctLen.toFixed(2)}`);

    el.resultPercentMain.textContent = formatPercent(stats.correct, stats.total);
    el.resCorrectVal.textContent = String(stats.correct);
    el.resCorrectPct.textContent = formatPercent(stats.correct, stats.total);
    el.resWrongVal.textContent = String(totalErrors);
    el.resWrongPct.textContent = formatPercent(totalErrors, stats.total);
    el.resTimeVal.textContent = formatDuration(state.elapsedMs);
    el.resTotalSub.textContent = `из ${stats.total} ${pluralize(stats.total, "вопроса", "вопросов", "вопросов")}`;

    const modeTitle = el.resultsView.querySelector(".results-title");
    if (modeTitle) {
      if (state.mode === "blocks") modeTitle.textContent = "Тренировка по блокам завершена";
      else if (state.mode === "exam") modeTitle.textContent = "Реальный тест завершён";
      else modeTitle.textContent = "Марафон завершён";
    }

    const unansweredNote = stats.unanswered > 0 ? ` Без ответа: ${stats.unanswered} (засчитаны как ошибки).` : "";
    if (state.mode === "marathon") {
      el.resultsSubtitle.textContent = `Сохранено полных попыток для статистики: ${history.length} из ${MAX_HISTORY_ATTEMPTS}.`;
    } else if (state.mode === "blocks") {
      el.resultsSubtitle.textContent = `Режим по блокам ДЕ — в общую историю 5 полных марафонов не записывается.`;
    } else {
      el.resultsSubtitle.textContent = `Симуляция реального теста — в общую историю 5 полных марафонов не записывается.${unansweredNote}`;
    }

    const showMarathonHistory = state.mode === "marathon";
    el.resultsMistakesCard.classList.toggle("hidden", !showMarathonHistory);
    el.resultsAnalyticsGrid.classList.toggle("is-single", !showMarathonHistory);

    el.btnRestartFromResults.textContent = state.mode === "exam"
      ? "Новый вариант"
      : (state.mode === "blocks" ? "Повторить блоки" : "Пройти заново");

    renderBlockStats();
    if (showMarathonHistory) {
      renderAttemptsAndMistakes(el.resultsAttemptsStrip, el.resultsMistakesChart, "review");
    }
    populateReviewBlockSelect();
    syncReviewFilterControls();
    renderReviewList();
  }

  function renderBlockStats() {
    const list = getBlockStats();
    el.blockStatsList.innerHTML = "";

    for (const bs of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "block-stat-row";
      const wrongTotal = bs.wrong + (bs.unanswered || 0);
      btn.innerHTML = `
        <div class="block-stat-top">
          <span class="block-stat-name">${escapeHtml(bs.block.code)} · ${escapeHtml(bs.block.title)}</span>
          <span class="block-stat-nums">${bs.correct} / ${bs.total} (${escapeHtml(formatPercent(bs.correct, bs.total))})</span>
        </div>
        <div class="bar-track">
          <div class="bar-fill" style="width: ${bs.pct.toFixed(1)}%"></div>
        </div>
        <div class="block-stat-meta">
          <span>Верно: ${bs.correct}</span>
          <span>Ошибок: ${wrongTotal}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        reviewBlockId = String(bs.block.id);
        reviewFilter = "all";
        syncReviewFilterControls();
        renderReviewList();
        el.reviewSection.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      el.blockStatsList.appendChild(btn);
    }
  }

  function renderAttemptsAndMistakes(stripEl, chartEl, clickMode) {
    stripEl.innerHTML = "";
    chartEl.innerHTML = "";

    const toggleClearBtn = (disabled) => {
      if (stripEl === el.resultsAttemptsStrip) el.btnClearHistoryResults.disabled = disabled;
      if (stripEl === el.historyAttemptsStrip) el.btnClearHistoryPanel.disabled = disabled;
    };

    if (history.length === 0) {
      toggleClearBtn(true);
      chartEl.innerHTML = `
        <div class="chart-empty">
          Пока нет завершённых полных попыток.<br>
          Пройдите все ${dataset.questions.length} вопросов, чтобы собрать статистику частых ошибок.
        </div>
      `;
      return;
    }

    toggleClearBtn(false);

    // Show chips for last 5 attempts
    history.forEach((att, idx) => {
      const chip = document.createElement("div");
      chip.className = "attempt-chip";
      const label = idx === 0 ? "Последняя" : `Попытка #${history.length - idx}`;
      chip.innerHTML = `
        <strong>${escapeHtml(label)}: ${att.correctCount}/${att.total} (${escapeHtml(formatPercent(att.correctCount, att.total))})</strong>
        <span>${escapeHtml(formatDateShort(att.completedAt))} · ${escapeHtml(formatDuration(att.durationMs))}</span>
      `;
      stripEl.appendChild(chip);
    });

    // Aggregate mistake frequencies across saved attempts
    const freqMap = getFrequentMistakesMap();
    const sorted = Array.from(freqMap.entries())
      .map(([qId, count]) => ({
        qId,
        count,
        qIndex: getQuestionIndexById(qId),
        q: questionsById.get(qId)
      }))
      .filter((item) => item.q)
      .sort((a, b) => b.count - a.count || a.qId - b.qId);

    if (sorted.length === 0) {
      chartEl.innerHTML = `
        <div class="chart-empty">
          В последних ${history.length} ${pluralize(history.length, "попытке", "попытках", "попытках")} ошибок не было — отличный результат!
        </div>
      `;
      return;
    }

    const totalAttempts = history.length;
    const maxShown = 15;
    const shown = sorted.slice(0, maxShown);

    for (const item of shown) {
      const block = blocksById.get(item.q.blockId);
      const pct = Math.max(8, (item.count / totalAttempts) * 100);
      const refText = item.qIndex !== -1 ? `№${item.qIndex + 1} (${block.code})` : `${block.code} · №${item.q.sourceNumber}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mistake-bar-btn";
      btn.title = item.qIndex !== -1 ? `Перейти к вопросу ${item.qIndex + 1}` : `Открыть блок ${block.code} с этим вопросом`;
      btn.innerHTML = `
        <div class="mistake-bar-head">
          <span class="mistake-bar-title">
            <span class="q-ref">${escapeHtml(refText)}</span>
            ${escapeHtml(item.q.text)}
          </span>
          <span class="mistake-bar-count">${item.count} из ${totalAttempts}</span>
        </div>
        <div class="mistake-bar-track">
          <div class="mistake-bar-fill" style="width: ${pct.toFixed(1)}%"></div>
        </div>
      `;
      btn.addEventListener("click", () => {
        if (clickMode === "review" && item.qIndex !== -1) {
          jumpToQuestionInReview(item.q.id);
        } else if (item.qIndex !== -1) {
          state.currentIndex = item.qIndex;
          saveCurrentState();
          setView("quiz");
        } else {
          // Question is not inside the currently active subset (e.g. exam/single block) — jump straight to its block
          startNewAttempt("blocks", { blockIds: [item.q.blockId] });
          const idx = getQuestionIndexById(item.q.id);
          if (idx !== -1) goToQuestion(idx);
        }
      });
      chartEl.appendChild(btn);
    }

    if (sorted.length > maxShown) {
      const note = document.createElement("div");
      note.className = "panel-hint";
      note.style.marginTop = "4px";
      note.textContent = `Показаны топ-${maxShown} из ${sorted.length} вопросов с ошибками.`;
      chartEl.appendChild(note);
    }
  }

  function syncModeControls() {
    const mode = prefs.selectedMode;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const active = tab.dataset.mode === mode;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    });

    el.modeNoteMarathon.classList.toggle("hidden", mode !== "marathon");
    el.modeConfigBlocks.classList.toggle("hidden", mode !== "blocks");
    el.modeConfigExam.classList.toggle("hidden", mode !== "exam");

    const selectedBlockCount = prefs.selectedBlockIds.length;
    const selectedQuestionsCount = getQuestionsForBlocks(prefs.selectedBlockIds).length;
    el.selectedBlocksSummary.textContent = `Выбрано: ${selectedQuestionsCount} вопр.`;

    const examPoolLen = getExamPoolIds().length;
    const clampedExamCount = getClampedExamCount();
    el.examAllBlocksCheck.checked = prefs.examUseAllBlocks;
    el.examCountInput.max = String(Math.max(1, examPoolLen));
    el.examCountInput.value = String(clampedExamCount || prefs.examCount);

    document.querySelectorAll("[data-exam-count]").forEach((btn) => {
      const val = Number(btn.dataset.examCount);
      btn.disabled = val > examPoolLen && examPoolLen > 0;
      btn.classList.toggle("active", val === clampedExamCount);
    });

    if (mode === "marathon") {
      el.homeBlocksTitle.textContent = "Состав теста по блокам";
      el.homeBlocksHint.textContent = "Нажмите на блок для тренировки";
      el.btnHomeStart.textContent = `Начать марафон (${dataset.questions.length} вопр.)`;
      el.btnHomeStart.disabled = false;
    } else if (mode === "blocks") {
      el.homeBlocksTitle.textContent = "Выберите блоки ДЕ";
      el.homeBlocksHint.textContent = `Отмечено блоков: ${selectedBlockCount}`;
      el.btnHomeStart.textContent = selectedQuestionsCount > 0
        ? `Начать по блокам (${selectedQuestionsCount} вопр.)`
        : "Выберите хотя бы один блок";
      el.btnHomeStart.disabled = selectedQuestionsCount === 0;
    } else {
      el.homeBlocksTitle.textContent = prefs.examUseAllBlocks ? "Вопросы берутся из всех блоков" : "Выберите блоки для варианта";
      el.homeBlocksHint.textContent = prefs.examUseAllBlocks ? `Доступно: ${examPoolLen} вопр.` : `Отмечено: ${examPoolLen} вопр.`;
      el.btnHomeStart.textContent = clampedExamCount > 0
        ? `Начать тест (${clampedExamCount} вопр.)`
        : "Выберите хотя бы один блок";
      el.btnHomeStart.disabled = clampedExamCount === 0;
    }
  }

  function renderHistoryPanel() {
    const stats = getProgressStats();
    const totalAll = dataset.questions.length;
    el.homeMetaTag.textContent = `${totalAll} ${pluralize(totalAll, "вопрос", "вопроса", "вопросов")} · ${dataset.blocks.length} ${pluralize(dataset.blocks.length, "блок", "блока", "блоков")}`;
    el.homeTitle.textContent = dataset.title || "Тест-марафон";

    syncModeControls();

    el.homeAttemptBanner.classList.remove("hidden", "is-completed");
    el.btnHomeResume.classList.add("hidden");
    el.btnHomeReview.classList.add("hidden");
    el.btnHomeRestart.classList.add("hidden");

    const modeName = getModeLabel(state.mode);
    const hasActiveUnfinished = !state.completed && (stats.answered > 0 || stats.skipped > 0 || state.elapsedMs > 0);

    if (state.completed) {
      el.homeAttemptBanner.classList.add("is-completed");
      const errs = stats.wrong + stats.unanswered;
      el.homeAttemptBanner.textContent = `Последняя попытка (${modeName}): ${stats.correct}/${stats.total} (${formatPercent(stats.correct, stats.total)}) · Ошибок: ${errs} · Время: ${formatDuration(state.elapsedMs)}`;
      el.btnHomeReview.classList.remove("hidden");
    } else if (hasActiveUnfinished) {
      const skippedText = stats.skipped > 0 ? ` · Пропущено: ${stats.skipped}` : "";
      const scorePart = isExamMode()
        ? ""
        : ` · Верно: ${stats.correct} · Ошибок: ${stats.wrong}`;
      el.homeAttemptBanner.textContent = `Незавершённая попытка (${modeName}): отвечено ${stats.answered} из ${stats.total}${scorePart}${skippedText} · Время: ${formatDuration(state.elapsedMs)}`;
      el.btnHomeResume.classList.remove("hidden");
      el.btnHomeRestart.classList.remove("hidden");
    } else {
      el.homeAttemptBanner.classList.add("hidden");
    }

    const selectableMode = prefs.selectedMode === "blocks" || (prefs.selectedMode === "exam" && !prefs.examUseAllBlocks);
    el.homeBlocksPreview.innerHTML = "";
    for (const block of dataset.blocks) {
      const count = dataset.questions.filter((q) => q.blockId === block.id).length;
      const isSelected = prefs.selectedBlockIds.includes(block.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "home-block-item";
      if (selectableMode && isSelected) btn.classList.add("is-selected");
      if (prefs.selectedMode === "exam" && prefs.examUseAllBlocks) btn.classList.add("is-dimmed");

      const checkHtml = selectableMode
        ? `<span class="home-block-check" aria-hidden="true">${isSelected ? "✓" : ""}</span>`
        : "";

      btn.innerHTML = `
        ${checkHtml}
        <span class="home-block-item-name" title="${escapeHtml(block.code + " · " + block.title)}">
          <strong>${escapeHtml(block.code)}</strong>${escapeHtml(block.title)}
        </span>
        <span class="home-block-item-count">${count} вопр.</span>
      `;

      btn.addEventListener("click", () => {
        if (selectableMode) {
          if (prefs.selectedBlockIds.includes(block.id)) {
            prefs.selectedBlockIds = prefs.selectedBlockIds.filter((id) => id !== block.id);
          } else {
            prefs.selectedBlockIds = [...prefs.selectedBlockIds, block.id];
          }
          savePrefs();
          renderHistoryPanel();
        } else {
          // Quick-jump from marathon/all-exam overview into practicing just this block
          prefs.selectedMode = "blocks";
          prefs.selectedBlockIds = [block.id];
          savePrefs();
          renderHistoryPanel();
        }
      });

      el.homeBlocksPreview.appendChild(btn);
    }

    renderAttemptsAndMistakes(el.historyAttemptsStrip, el.historyMistakesChart, state.completed ? "review" : "quiz");
  }

  function populateReviewBlockSelect() {
    el.reviewBlockSelect.innerHTML = `<option value="all">Все блоки (ДЕ)</option>`;
    for (const block of getActiveBlocks()) {
      const opt = document.createElement("option");
      opt.value = String(block.id);
      opt.textContent = `${block.code} · ${block.title}`;
      el.reviewBlockSelect.appendChild(opt);
    }
  }

  function syncReviewFilterControls() {
    document.querySelectorAll("[data-review-filter]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.reviewFilter === reviewFilter);
    });
    el.reviewBlockSelect.value = reviewBlockId;
  }

  function renderReviewList() {
    const freqMap = getFrequentMistakesMap();
    const ordered = getOrderedQuestions();
    const filtered = ordered
      .map((q, idx) => ({ q, idx, selected: state.answers[q.id] }))
      .filter((item) => {
        if (reviewBlockId !== "all" && String(item.q.blockId) !== reviewBlockId) return false;
        const isCorrect = item.selected === item.q.correctIndex;
        if (reviewFilter === "wrong" && isCorrect) return false;
        if (reviewFilter === "correct" && !isCorrect) return false;
        return true;
      });

    el.reviewCountHint.textContent = `Показано вопросов: ${filtered.length} из ${ordered.length}`;
    el.reviewList.innerHTML = "";

    if (filtered.length === 0) {
      el.reviewList.innerHTML = `<div class="chart-empty">По выбранному фильтру вопросов нет.</div>`;
      return;
    }

    for (const item of filtered) {
      const { q, idx, selected } = item;
      const block = blocksById.get(q.blockId);
      const isUnanswered = selected === undefined;
      const isCorrect = selected === q.correctIndex;
      const errCount = freqMap.get(q.id) || 0;

      const card = document.createElement("article");
      card.className = `review-item ${isCorrect ? "is-correct" : "is-wrong"}`;
      card.id = `review-q-${q.id}`;

      const freqBadge = errCount > 0 && history.length > 0
        ? `<span class="status-tag is-freq">Ошибок: ${errCount}/${history.length}</span>`
        : "";

      const statusBadgeClass = isCorrect ? "is-correct" : (isUnanswered ? "is-unanswered" : "is-wrong");
      const statusBadgeText = isCorrect ? "Верно" : (isUnanswered ? "Без ответа" : "Неверно");

      const optionOrder = getOptionOrder(q);
      const optionsHtml = optionOrder
        .map((origIdx, displayIdx) => {
          const optText = q.options[origIdx];
          const isRightOpt = origIdx === q.correctIndex;
          const isUserOpt = origIdx === selected;
          let cls = "review-option";
          let note = "";
          if (isRightOpt) {
            cls += " is-correct";
            note = ` <span class="option-note">(правильный ответ)</span>`;
          } else if (isUserOpt) {
            cls += " is-wrong";
            note = ` <span class="option-note">(ваш ответ — неверно)</span>`;
          }
          return `<li class="${cls}">${displayIdx + 1}) ${escapeHtml(optText)}${note}</li>`;
        })
        .join("");

      card.innerHTML = `
        <div class="review-item-head">
          <div class="review-badges">
            <span class="block-tag">${escapeHtml(block.code)}</span>
            <span class="question-counter">Вопрос ${idx + 1}</span>
            <span class="source-number">№${q.sourceNumber} в PDF</span>
          </div>
          <div class="review-badges">
            ${freqBadge}
            <span class="status-tag ${statusBadgeClass}">${statusBadgeText}</span>
          </div>
        </div>
        <h4 class="review-question-text">${escapeHtml(q.text)}</h4>
        <ul class="review-options">${optionsHtml}</ul>
      `;

      el.reviewList.appendChild(card);
    }
  }

  function jumpToQuestionInReview(qId) {
    if (activeView !== "results") {
      setView("results");
    }
    reviewFilter = "all";
    reviewBlockId = "all";
    syncReviewFilterControls();
    renderReviewList();

    const target = document.getElementById(`review-q-${qId}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      target.classList.remove("is-highlighted");
      // Force reflow so animation/transition triggers again if clicked repeatedly
      void target.offsetWidth;
      target.classList.add("is-highlighted");
      window.setTimeout(() => target.classList.remove("is-highlighted"), 2200);
    }
  }

  /* -------------------- Modals -------------------- */

  function openConfirmModal(title, message, okText, onConfirm) {
    el.confirmTitle.textContent = title;
    el.confirmMessage.textContent = message;
    el.btnConfirmOk.textContent = okText;
    confirmCallback = onConfirm;
    el.confirmModal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    el.confirmModal.classList.add("hidden");
    confirmCallback = null;
  }

  function openMobileGridModal() {
    el.mobileGridModal.classList.remove("hidden");
    const activeBtn = el.mobilePalette.querySelector(`.q-num-btn[data-index="${state.currentIndex}"]`);
    if (activeBtn) {
      activeBtn.scrollIntoView({ block: "center" });
    }
  }

  function closeMobileGridModal() {
    el.mobileGridModal.classList.add("hidden");
  }

  /* -------------------- Events -------------------- */

  function bindEvents() {
    el.btnPrev.addEventListener("click", goPrev);
    el.btnPrevMob.addEventListener("click", goPrev);
    el.btnNext.addEventListener("click", goNext);
    el.btnNextMob.addEventListener("click", goNext);
    el.btnSkip.addEventListener("click", skipCurrentQuestion);
    el.btnSkipMob.addEventListener("click", skipCurrentQuestion);
    el.btnFinish.addEventListener("click", finishAttempt);
    el.btnFinishMob.addEventListener("click", finishAttempt);
    el.btnSidebarFinish.addEventListener("click", finishAttempt);
    el.btnJumpSkipped.addEventListener("click", jumpToFirstSkipped);
    el.btnSidebarJumpSkipped.addEventListener("click", jumpToFirstSkipped);

    el.btnOpenMobileGrid.addEventListener("click", openMobileGridModal);
    el.btnCloseMobileGrid.addEventListener("click", closeMobileGridModal);
    el.mobileGridModal.addEventListener("click", (e) => {
      if (e.target === el.mobileGridModal) closeMobileGridModal();
    });

    el.btnResetAttempt.addEventListener("click", () => {
      openConfirmModal(
        "Сбросить текущую попытку?",
        "Текущий прогресс и таймер будут сброшены. История последних 5 завершённых попыток сохранится.",
        "Сбросить",
        resetCurrentAttempt
      );
    });

    el.btnRestartFromResults.addEventListener("click", resetCurrentAttempt);

    el.btnScrollToReview.addEventListener("click", () => {
      el.reviewSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    el.btnBrandHome.addEventListener("click", () => {
      if (dataset) setView("history");
    });

    el.btnHomeStart.addEventListener("click", () => {
      const stats = getProgressStats();
      const hasUnfinished = !state.completed && (stats.answered > 0 || stats.skipped > 0 || state.elapsedMs > 0);
      const launch = () => startNewAttempt(prefs.selectedMode);

      if (hasUnfinished) {
        openConfirmModal(
          "Начать новую попытку?",
          "Текущая незавершённая попытка и таймер будут сброшены. История последних 5 полных марафонов сохранится.",
          "Начать",
          launch
        );
      } else {
        launch();
      }
    });

    el.btnHomeResume.addEventListener("click", () => {
      setView("quiz");
    });

    el.btnHomeReview.addEventListener("click", () => {
      setView("results");
    });

    el.btnHomeRestart.addEventListener("click", () => {
      openConfirmModal(
        "Сбросить текущую попытку?",
        "Текущий прогресс и таймер будут сброшены. История последних 5 полных марафонов сохранится.",
        "Сбросить",
        () => {
          stopTimer();
          state = {
            mode: state.mode,
            blockIds: state.blockIds.slice(),
            currentIndex: 0,
            answers: {},
            skipped: [],
            questionOrder: generateQuestionOrder(state.questionOrder),
            optionOrders: generateOptionOrdersForIds(state.questionOrder),
            elapsedMs: 0,
            completed: false,
            completedAttemptId: null
          };
          saveCurrentState();
          renderHistoryPanel();
          updateTopbar();
        }
      );
    });

    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const mode = tab.dataset.mode;
        if (!VALID_MODES.has(mode)) return;
        prefs.selectedMode = mode;
        savePrefs();
        renderHistoryPanel();
      });
    });

    el.btnSelectAllBlocks.addEventListener("click", () => {
      prefs.selectedBlockIds = dataset.blocks.map((b) => b.id);
      savePrefs();
      renderHistoryPanel();
    });

    el.btnClearBlocks.addEventListener("click", () => {
      prefs.selectedBlockIds = [];
      savePrefs();
      renderHistoryPanel();
    });

    document.querySelectorAll("[data-exam-count]").forEach((btn) => {
      btn.addEventListener("click", () => {
        prefs.examCount = Number(btn.dataset.examCount);
        savePrefs();
        syncModeControls();
      });
    });

    el.examCountInput.addEventListener("input", () => {
      const val = parseInt(el.examCountInput.value, 10);
      if (Number.isFinite(val) && val > 0) {
        prefs.examCount = val;
        savePrefs();
        syncModeControls();
      }
    });

    el.examAllBlocksCheck.addEventListener("change", () => {
      prefs.examUseAllBlocks = el.examAllBlocksCheck.checked;
      savePrefs();
      renderHistoryPanel();
    });

    el.btnToggleHistory.addEventListener("click", () => {
      if (activeView === "history") {
        setView(state.completed ? "results" : "quiz");
      } else {
        setView("history");
      }
    });

    const handleClearHistory = () => {
      openConfirmModal(
        "Очистить историю попыток?",
        "Будут удалены сохранённые результаты последних 5 полных попыток и график частых ошибок.",
        "Очистить",
        clearHistoryData
      );
    };
    el.btnClearHistoryResults.addEventListener("click", handleClearHistory);
    el.btnClearHistoryPanel.addEventListener("click", handleClearHistory);

    el.btnConfirmCancel.addEventListener("click", closeConfirmModal);
    el.btnConfirmOk.addEventListener("click", () => {
      const cb = confirmCallback;
      closeConfirmModal();
      if (typeof cb === "function") cb();
    });
    el.confirmModal.addEventListener("click", (e) => {
      if (e.target === el.confirmModal) closeConfirmModal();
    });

    document.querySelectorAll("[data-review-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        reviewFilter = btn.dataset.reviewFilter;
        syncReviewFilterControls();
        renderReviewList();
      });
    });

    el.reviewBlockSelect.addEventListener("change", () => {
      reviewBlockId = el.reviewBlockSelect.value;
      renderReviewList();
    });

    // Visibility & unload timer safety
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopTimer();
        saveCurrentState();
      } else if (activeView === "quiz" && !state.completed) {
        startTimer();
      }
    });

    window.addEventListener("beforeunload", () => {
      stopTimer();
      saveCurrentState();
    });

    // Keyboard shortcuts for desktop marathon experience
    document.addEventListener("keydown", (e) => {
      if (!el.confirmModal.classList.contains("hidden")) {
        if (e.key === "Escape") closeConfirmModal();
        return;
      }
      if (!el.mobileGridModal.classList.contains("hidden")) {
        if (e.key === "Escape") closeMobileGridModal();
        return;
      }
      if (activeView !== "quiz") return;

      const tag = e.target && e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key >= "1" && e.key <= "4") {
        const displayIdx = Number(e.key) - 1;
        const q = getOrderedQuestions()[state.currentIndex];
        const order = q ? getOptionOrder(q) : [];
        const canAnswer = q && displayIdx < order.length && (isExamMode() || state.answers[q.id] === undefined);
        if (canAnswer) {
          e.preventDefault();
          selectAnswer(order[displayIdx]);
        }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "s" || e.key === "S" || e.key === "ы" || e.key === "Ы") {
        e.preventDefault();
        skipCurrentQuestion();
      } else if (e.key === "Enter") {
        const q = getOrderedQuestions()[state.currentIndex];
        const stats = getProgressStats();
        if (state.answers[q.id] !== undefined) {
          e.preventDefault();
          if (stats.remaining === 0) {
            finishAttempt();
          } else {
            goNext();
          }
        }
      }
    });
  }

  /* -------------------- Bootstrap -------------------- */

  async function init() {
    bindEvents();

    try {
      const response = await fetch("./data/questions.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      dataset = await response.json();

      if (!dataset || !Array.isArray(dataset.blocks) || !Array.isArray(dataset.questions) || dataset.questions.length === 0) {
        throw new Error("Некорректный формат файла data/questions.json");
      }

      blocksById = new Map(dataset.blocks.map((b) => [b.id, b]));
      questionsById = new Map(dataset.questions.map((q) => [q.id, q]));

      prefs = sanitizeLoadedPrefs(loadFromStorage(STORAGE_PREFS_KEY, null));
      history = sanitizeLoadedHistory(loadFromStorage(STORAGE_HISTORY_KEY, []));
      const loaded = sanitizeLoadedState(loadFromStorage(STORAGE_CURRENT_KEY, null));
      state = loaded.clean;
      if (loaded.needsSave) {
        saveCurrentState();
      }

      buildPaletteContainers();

      // Default landing screen: statistics & start page
      setView("history");
    } catch (err) {
      el.loadingView.classList.remove("hidden");
      el.loadingView.innerHTML = `
        <h3 style="margin-top:0;color:#b91c1c;">Не удалось загрузить вопросы</h3>
        <p>${escapeHtml(err.message || "Ошибка загрузки")}</p>
        <p style="font-size:13px;">Если вы открыли <code>index.html</code> напрямую с диска (<code>file://</code>), браузер блокирует загрузку JSON через <code>fetch</code>. На GitHub Pages или через любой локальный сервер (например, <code>python -m http.server</code>) всё работает автоматически.</p>
      `;
    }
  }

  init();
})();
