(() => {
  "use strict";

  const STORAGE_CURRENT_KEY = "marathon_test_v1_current";
  const STORAGE_HISTORY_KEY = "marathon_test_v1_history";
  const MAX_HISTORY_ATTEMPTS = 5;
  const DONUT_CIRCUMFERENCE = 2 * Math.PI * 50;
  const AUTO_ADVANCE_CORRECT_MS = 1100;
  const AUTO_ADVANCE_WRONG_MS = 1800;

  let dataset = null;
  let blocksById = new Map();
  let questionsById = new Map();

  let state = {
    currentIndex: 0,
    answers: {},      // { [questionId]: selectedOriginalOptionIndex }
    skipped: [],      // [questionId, ...]
    questionOrder: [], // [questionId, ...] shuffled question order
    optionOrders: {}, // { [questionId]: [origIdx, ...] } shuffled display order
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
  let autoAdvanceTimeout = null;
  let autoAdvanceDelayMs = 0;
  let confirmCallback = null;

  // DOM references
  const el = {
    headerSubtitle: document.getElementById("headerSubtitle"),
    topbarStats: document.getElementById("topbarStats"),
    statCorrect: document.getElementById("statCorrect"),
    statWrong: document.getElementById("statWrong"),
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
    btnHomeStart: document.getElementById("btnHomeStart"),
    btnHomeReview: document.getElementById("btnHomeReview"),
    btnHomeRestart: document.getElementById("btnHomeRestart"),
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

  function generateQuestionOrder() {
    const ids = dataset.questions.map((q) => q.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = ids[i];
      ids[i] = ids[j];
      ids[j] = tmp;
    }
    return ids;
  }

  function isValidQuestionOrder(arr) {
    if (!Array.isArray(arr) || arr.length !== dataset.questions.length) return false;
    const seen = new Set();
    for (const val of arr) {
      if (!questionsById.has(val) || seen.has(val)) return false;
      seen.add(val);
    }
    return seen.size === dataset.questions.length;
  }

  function getOrderedQuestions() {
    if (!isValidQuestionOrder(state.questionOrder)) {
      state.questionOrder = generateQuestionOrder();
    }
    return state.questionOrder.map((id) => questionsById.get(id));
  }

  function getQuestionIndexById(qId) {
    if (!isValidQuestionOrder(state.questionOrder)) {
      state.questionOrder = generateQuestionOrder();
    }
    return state.questionOrder.indexOf(qId);
  }

  function generateAllOptionOrders() {
    const orders = {};
    for (const q of dataset.questions) {
      orders[q.id] = createShuffledOrder(q.options.length);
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

  function sanitizeLoadedState(raw) {
    const clean = {
      currentIndex: 0,
      answers: {},
      skipped: [],
      questionOrder: [],
      optionOrders: {},
      elapsedMs: 0,
      completed: false,
      completedAttemptId: null
    };
    const needsSave = !raw || typeof raw !== "object" || !raw.optionOrders || typeof raw.optionOrders !== "object" || !Array.isArray(raw.questionOrder);
    let generatedAny = false;

    if (!raw || typeof raw !== "object") {
      clean.questionOrder = generateQuestionOrder();
      clean.optionOrders = generateAllOptionOrders();
      return { clean, needsSave: true };
    }

    if (isValidQuestionOrder(raw.questionOrder)) {
      clean.questionOrder = raw.questionOrder;
    } else {
      clean.questionOrder = generateQuestionOrder();
      generatedAny = true;
    }

    const total = dataset.questions.length;
    if (Number.isInteger(raw.currentIndex) && raw.currentIndex >= 0 && raw.currentIndex < total) {
      clean.currentIndex = raw.currentIndex;
    }

    if (raw.answers && typeof raw.answers === "object") {
      for (const [idStr, optIdx] of Object.entries(raw.answers)) {
        const q = questionsById.get(Number(idStr));
        if (q && Number.isInteger(optIdx) && optIdx >= 0 && optIdx < q.options.length) {
          clean.answers[q.id] = optIdx;
        }
      }
    }

    if (Array.isArray(raw.skipped)) {
      const seen = new Set();
      for (const idVal of raw.skipped) {
        const id = Number(idVal);
        if (questionsById.has(id) && clean.answers[id] === undefined && !seen.has(id)) {
          seen.add(id);
          clean.skipped.push(id);
        }
      }
    }

    for (const q of dataset.questions) {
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
    if (raw.completed === true && answeredCount === total) {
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
    let correct = 0;
    let wrong = 0;
    const total = dataset.questions.length;

    for (const q of dataset.questions) {
      const selected = state.answers[q.id];
      if (selected === undefined) continue;
      if (selected === q.correctIndex) correct++;
      else wrong++;
    }

    const answered = correct + wrong;
    const skipped = state.skipped.filter((id) => state.answers[id] === undefined).length;
    const remaining = total - answered;
    return { total, correct, wrong, answered, skipped, remaining };
  }

  function getBlockStats() {
    return dataset.blocks.map((block) => {
      const qs = dataset.questions.filter((q) => q.blockId === block.id);
      let correct = 0;
      let wrong = 0;
      for (const q of qs) {
        const selected = state.answers[q.id];
        if (selected === undefined) continue;
        if (selected === q.correctIndex) correct++;
        else wrong++;
      }
      return {
        block,
        total: qs.length,
        correct,
        wrong,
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
      return selected === q.correctIndex ? "correct" : "wrong";
    }
    if (state.skipped.includes(q.id)) {
      return "skipped";
    }
    return "empty";
  }

  function clearAutoAdvance() {
    if (autoAdvanceTimeout !== null) {
      window.clearTimeout(autoAdvanceTimeout);
      autoAdvanceTimeout = null;
    }
    autoAdvanceDelayMs = 0;
    const bar = el.feedbackBanner.querySelector(".feedback-countdown-bar");
    if (bar) bar.remove();
    const pauseBtn = el.feedbackBanner.querySelector(".feedback-pause-btn");
    if (pauseBtn) pauseBtn.remove();
  }

  function scheduleAutoAdvance(isRight) {
    clearAutoAdvance();
    if (activeView !== "quiz") return;

    const delay = isRight ? AUTO_ADVANCE_CORRECT_MS : AUTO_ADVANCE_WRONG_MS;
    autoAdvanceDelayMs = delay;

    autoAdvanceTimeout = window.setTimeout(() => {
      autoAdvanceTimeout = null;
      autoAdvanceDelayMs = 0;
      if (activeView !== "quiz") return;

      const stats = getProgressStats();
      if (stats.remaining === 0) {
        finishAttempt();
        return;
      }

      const nextIdx = findNextUnansweredIndex(state.currentIndex, true);
      if (nextIdx !== -1) {
        state.currentIndex = nextIdx;
        saveCurrentState();
        renderQuiz();
      }
    }, delay);
  }

  /* -------------------- View Switching -------------------- */

  function setView(view) {
    clearAutoAdvance();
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
    el.statCorrect.textContent = String(stats.correct);
    el.statWrong.textContent = String(stats.wrong);
    el.statSkipped.textContent = String(stats.skipped);
    el.timerDisplay.textContent = formatDuration(state.elapsedMs);
    el.historyCountBadge.textContent = String(history.length);

    const pct = stats.total ? (stats.answered / stats.total) * 100 : 0;
    el.overallProgressFill.style.width = `${pct.toFixed(2)}%`;

    el.headerSubtitle.textContent = `${stats.answered} из ${stats.total} отвечено`;

    const hasProgress = stats.answered > 0 || stats.skipped > 0 || state.elapsedMs > 0;
    const isOnHome = activeView === "history";
    el.btnToggleHistory.classList.toggle("hidden", isOnHome && !hasProgress && !state.completed);
    el.btnToggleHistoryLabel.textContent = isOnHome
      ? (state.completed ? "Разбор" : "К тесту")
      : "Статистика";
    el.btnResetAttempt.classList.toggle("hidden", !hasProgress);
  }

  /* -------------------- Quiz Rendering -------------------- */

  function buildPaletteContainers() {
    const total = dataset.questions.length;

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
      btn.classList.remove("is-correct", "is-wrong", "is-skipped", "is-current");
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

    el.btnSidebarJumpSkipped.classList.toggle("hidden", !hasSkipped);
    el.btnSidebarJumpSkipped.textContent = `К пропущенному (${stats.skipped})`;
    el.btnSidebarFinish.classList.toggle("hidden", !allAnswered);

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

      if (isAnswered) {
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

    if (isAnswered) {
      const isRight = selected === q.correctIndex;
      el.feedbackBanner.classList.remove("hidden", "is-correct", "is-wrong");
      el.feedbackBanner.classList.add(isRight ? "is-correct" : "is-wrong");
      el.feedbackBanner.innerHTML = "";

      const msgSpan = document.createElement("span");
      msgSpan.textContent = isRight
        ? "Верно! Ответ зафиксирован."
        : "Неверно. Ответ зафиксирован — правильный вариант выделен зелёным.";
      el.feedbackBanner.appendChild(msgSpan);

      if (autoAdvanceTimeout !== null && autoAdvanceDelayMs > 0) {
        const pauseBtn = document.createElement("button");
        pauseBtn.type = "button";
        pauseBtn.className = "feedback-pause-btn";
        pauseBtn.textContent = "Остаться";
        pauseBtn.addEventListener("click", clearAutoAdvance);
        el.feedbackBanner.appendChild(pauseBtn);

        const bar = document.createElement("div");
        bar.className = "feedback-countdown-bar";
        bar.style.animationDuration = `${autoAdvanceDelayMs}ms`;
        el.feedbackBanner.appendChild(bar);
      }
    } else {
      el.feedbackBanner.classList.add("hidden");
      el.feedbackBanner.innerHTML = "";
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

    el.btnFinish.classList.toggle("hidden", !allAnswered);
    el.btnFinishMob.classList.toggle("hidden", !allAnswered);

    updateTopbar();
    updatePalettes();
  }

  /* -------------------- Quiz Actions -------------------- */

  function goToQuestion(index) {
    if (index < 0 || index >= dataset.questions.length) return;
    clearAutoAdvance();
    state.currentIndex = index;
    saveCurrentState();
    renderQuiz();
  }

  function selectAnswer(origOptIdx) {
    const q = getOrderedQuestions()[state.currentIndex];
    if (state.answers[q.id] !== undefined) return; // Lock answer
    if (!Number.isInteger(origOptIdx) || origOptIdx < 0 || origOptIdx >= q.options.length) return;

    syncTimerTick();
    state.answers[q.id] = origOptIdx;
    state.skipped = state.skipped.filter((id) => id !== q.id);

    saveCurrentState();
    const isRight = origOptIdx === q.correctIndex;
    scheduleAutoAdvance(isRight);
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
    clearAutoAdvance();
    const q = getOrderedQuestions()[state.currentIndex];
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
    } else if (state.currentIndex < dataset.questions.length - 1) {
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
    const total = dataset.questions.length;
    if (state.currentIndex < total - 1) {
      goToQuestion(state.currentIndex + 1);
    }
  }

  function finishAttempt() {
    clearAutoAdvance();
    const stats = getProgressStats();
    if (stats.remaining > 0) {
      const nextIdx = findNextUnansweredIndex(state.currentIndex, true);
      if (nextIdx !== -1) goToQuestion(nextIdx);
      return;
    }

    syncTimerTick();

    if (!state.completed) {
      const wrongQuestionIds = dataset.questions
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

      state.completed = true;
      state.completedAttemptId = attemptId;
      saveHistory();
      saveCurrentState();
    }

    reviewFilter = "all";
    reviewBlockId = "all";
    setView("results");
  }

  function resetCurrentAttempt() {
    clearAutoAdvance();
    stopTimer();
    state = {
      currentIndex: 0,
      answers: {},
      skipped: [],
      questionOrder: generateQuestionOrder(),
      optionOrders: generateAllOptionOrders(),
      elapsedMs: 0,
      completed: false,
      completedAttemptId: null
    };
    saveCurrentState();
    setView("quiz");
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
    const correctLen = stats.total ? (stats.correct / stats.total) * DONUT_CIRCUMFERENCE : 0;
    const wrongLen = stats.total ? (stats.wrong / stats.total) * DONUT_CIRCUMFERENCE : 0;

    el.donutCorrect.setAttribute("stroke-dasharray", `${correctLen.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`);
    el.donutCorrect.setAttribute("stroke-dashoffset", "0");

    el.donutWrong.setAttribute("stroke-dasharray", `${wrongLen.toFixed(2)} ${DONUT_CIRCUMFERENCE.toFixed(2)}`);
    el.donutWrong.setAttribute("stroke-dashoffset", `-${correctLen.toFixed(2)}`);

    el.resultPercentMain.textContent = formatPercent(stats.correct, stats.total);
    el.resCorrectVal.textContent = String(stats.correct);
    el.resCorrectPct.textContent = formatPercent(stats.correct, stats.total);
    el.resWrongVal.textContent = String(stats.wrong);
    el.resWrongPct.textContent = formatPercent(stats.wrong, stats.total);
    el.resTimeVal.textContent = formatDuration(state.elapsedMs);
    el.resTotalSub.textContent = `из ${stats.total} ${pluralize(stats.total, "вопроса", "вопросов", "вопросов")}`;

    el.resultsSubtitle.textContent = `Сохранено полных попыток для статистики: ${history.length} из ${MAX_HISTORY_ATTEMPTS}.`;

    renderBlockStats();
    renderAttemptsAndMistakes(el.resultsAttemptsStrip, el.resultsMistakesChart, "review");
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
          <span>Ошибок: ${bs.wrong}</span>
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
      .filter((item) => item.q && item.qIndex !== -1)
      .sort((a, b) => b.count - a.count || a.qIndex - b.qIndex);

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
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mistake-bar-btn";
      btn.title = `Перейти к вопросу ${item.qIndex + 1}`;
      btn.innerHTML = `
        <div class="mistake-bar-head">
          <span class="mistake-bar-title">
            <span class="q-ref">№${item.qIndex + 1} (${escapeHtml(block.code)})</span>
            ${escapeHtml(item.q.text)}
          </span>
          <span class="mistake-bar-count">${item.count} из ${totalAttempts}</span>
        </div>
        <div class="mistake-bar-track">
          <div class="mistake-bar-fill" style="width: ${pct.toFixed(1)}%"></div>
        </div>
      `;
      btn.addEventListener("click", () => {
        if (clickMode === "review") {
          jumpToQuestionInReview(item.q.id);
        } else {
          state.currentIndex = item.qIndex;
          saveCurrentState();
          setView("quiz");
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

  function renderHistoryPanel() {
    const stats = getProgressStats();
    el.homeMetaTag.textContent = `${stats.total} ${pluralize(stats.total, "вопрос", "вопроса", "вопросов")} · ${dataset.blocks.length} ${pluralize(dataset.blocks.length, "блок", "блока", "блоков")}`;
    el.homeTitle.textContent = dataset.title || "Тест-марафон";

    el.homeAttemptBanner.classList.remove("hidden", "is-completed");
    el.btnHomeReview.classList.add("hidden");
    el.btnHomeRestart.classList.add("hidden");

    if (state.completed) {
      el.homeAttemptBanner.classList.add("is-completed");
      el.homeAttemptBanner.textContent = `Последняя попытка завершена: ${stats.correct}/${stats.total} (${formatPercent(stats.correct, stats.total)}) · Ошибок: ${stats.wrong} · Время: ${formatDuration(state.elapsedMs)}`;
      el.btnHomeStart.textContent = "Начать новую попытку";
      el.btnHomeReview.classList.remove("hidden");
    } else if (stats.answered > 0 || stats.skipped > 0) {
      const skippedText = stats.skipped > 0 ? ` · Пропущено: ${stats.skipped}` : "";
      el.homeAttemptBanner.textContent = `Незавершённая попытка: отвечено ${stats.answered} из ${stats.total} · Верно: ${stats.correct} · Ошибок: ${stats.wrong}${skippedText} · Время: ${formatDuration(state.elapsedMs)}`;
      el.btnHomeStart.textContent = "Продолжить тест";
      el.btnHomeRestart.classList.remove("hidden");
    } else {
      el.homeAttemptBanner.classList.add("hidden");
      el.btnHomeStart.textContent = "Начать тест";
    }

    el.homeBlocksPreview.innerHTML = "";
    for (const block of dataset.blocks) {
      const count = dataset.questions.filter((q) => q.blockId === block.id).length;
      const row = document.createElement("div");
      row.className = "home-block-item";
      row.innerHTML = `
        <span class="home-block-item-name" title="${escapeHtml(block.code + " · " + block.title)}">
          <strong>${escapeHtml(block.code)}</strong>${escapeHtml(block.title)}
        </span>
        <span class="home-block-item-count">${count} вопр.</span>
      `;
      el.homeBlocksPreview.appendChild(row);
    }

    renderAttemptsAndMistakes(el.historyAttemptsStrip, el.historyMistakesChart, state.completed ? "review" : "quiz");
  }

  function populateReviewBlockSelect() {
    if (el.reviewBlockSelect.options.length > 1) return;
    for (const block of dataset.blocks) {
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
    const filtered = getOrderedQuestions()
      .map((q, idx) => ({ q, idx, selected: state.answers[q.id] }))
      .filter((item) => {
        if (reviewBlockId !== "all" && String(item.q.blockId) !== reviewBlockId) return false;
        const isCorrect = item.selected === item.q.correctIndex;
        if (reviewFilter === "wrong" && isCorrect) return false;
        if (reviewFilter === "correct" && !isCorrect) return false;
        return true;
      });

    el.reviewCountHint.textContent = `Показано вопросов: ${filtered.length} из ${dataset.questions.length}`;
    el.reviewList.innerHTML = "";

    if (filtered.length === 0) {
      el.reviewList.innerHTML = `<div class="chart-empty">По выбранному фильтру вопросов нет.</div>`;
      return;
    }

    for (const item of filtered) {
      const { q, idx, selected } = item;
      const block = blocksById.get(q.blockId);
      const isCorrect = selected === q.correctIndex;
      const errCount = freqMap.get(q.id) || 0;

      const card = document.createElement("article");
      card.className = `review-item ${isCorrect ? "is-correct" : "is-wrong"}`;
      card.id = `review-q-${q.id}`;

      const freqBadge = errCount > 0 && history.length > 0
        ? `<span class="status-tag is-freq">Ошибок: ${errCount}/${history.length}</span>`
        : "";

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
            <span class="status-tag ${isCorrect ? "is-correct" : "is-wrong"}">${isCorrect ? "Верно" : "Неверно"}</span>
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
      if (state.completed) {
        resetCurrentAttempt();
      } else {
        setView("quiz");
      }
    });

    el.btnHomeReview.addEventListener("click", () => {
      setView("results");
    });

    el.btnHomeRestart.addEventListener("click", () => {
      openConfirmModal(
        "Начать тест заново?",
        "Текущий прогресс и таймер будут сброшены, а варианты ответов перемешаются заново. История последних 5 завершённых попыток сохранится.",
        "Начать заново",
        resetCurrentAttempt
      );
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
        if (q && displayIdx < order.length && state.answers[q.id] === undefined) {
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
