(function () {
  "use strict";

  const BASE_PACK = window.CPQT_STUDY_PACK || { meta: {}, days: [], questions: [], quickQuiz: [] };
  const STORAGE_KEY = "cpqt_quest_state_v2";
  const LEGACY_KEY = "cpqt_10ngay_progress_v1";

  const LEVEL_TITLES = [
    "TẬP SỰ",
    "MÔN SINH",
    "HỌC GIẢ",
    "THƯ KÝ",
    "THAM TÁN",
    "CÔNG SỨ",
    "ĐẠI SỨ",
    "TRỌNG TÀI",
    "THẨM PHÁN",
    "HUYỀN THOẠI"
  ];

  const defaultSettings = () => ({
    preset: "sunset",     // sunset | midnight | daybreak
    customPrimary: "",    // "" = use preset default
    cardOpacity: 0.90,    // 0.70 .. 0.98
    fontSize: 15.5,       // 14 .. 20
    lineHeight: 1.72,     // 1.5 .. 2.0
    radius: 8,            // 0 .. 14
    pixelMotion: true,
    skySpeed: 1.0,        // 0.4 .. 2.0
    animStyle: "push",    // push | dissolve | vertical
    animDur: 420,         // 0 | 300 | 420 | 550
    soundFx: true,
    showHud: true
  });

  const defaultProgress = () => ({
    mastery: {},
    starred: [],
    lastQuestionNum: 1,
    quizAnswers: {},
    oralHistory: [],
    settings: defaultSettings(),
    customQuestions: {}, // { [num]: { title, day, type, outline, keywords, html } }
    extraQuestions: [],  // [ { num, title, day, type, outline, keywords, html } ]
    customQuiz: {}       // { [id]: { day, q, opts, ans, exp } }
  });

  function loadProgress() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return defaultProgress();
      const parsed = JSON.parse(raw);
      const base = defaultProgress();
      const mergedSettings = { ...defaultSettings(), ...(parsed.settings || {}) };
      if (mergedSettings.animDur === 240) mergedSettings.animDur = 420;
      if (mergedSettings.animDur === 140) mergedSettings.animDur = 280;
      return {
        ...base,
        ...parsed,
        starred: Array.isArray(parsed.starred) ? parsed.starred : [],
        oralHistory: Array.isArray(parsed.oralHistory) ? parsed.oralHistory : [],
        extraQuestions: Array.isArray(parsed.extraQuestions) ? parsed.extraQuestions : [],
        settings: mergedSettings
      };
    } catch {
      return defaultProgress();
    }
  }

  // Live merged data (base 91 + user edits + user additions)
  const DATA = {
    days: BASE_PACK.days || [],
    questions: [],
    quickQuiz: []
  };

  const enhancedCache = new Map();

  function rebuildMergedData() {
    enhancedCache.clear();
    const customQ = state.progress.customQuestions || {};
    const baseQs = (BASE_PACK.questions || []).map((orig) => {
      const ov = customQ[orig.num];
      const merged = ov ? { ...orig, ...ov, isEdited: true } : { ...orig, isEdited: false };
      return normalizeQuestion(merged);
    });
    const extraQs = (state.progress.extraQuestions || []).map((q) => normalizeQuestion({ ...q, isCustom: true }));
    DATA.questions = [...baseQs, ...extraQs];

    const customQz = state.progress.customQuiz || {};
    DATA.quickQuiz = (BASE_PACK.quickQuiz || []).map((qz) => {
      const ov = customQz[qz.id];
      return ov ? { ...qz, ...ov } : { ...qz };
    });
    if (Array.isArray(customQz.__extra)) {
      DATA.quickQuiz.push(...customQz.__extra);
    }
  }

  function normalizeQuestion(q) {
    const outline = Array.isArray(q.outline) ? q.outline : q.outline ? [q.outline] : [];
    const keywords = Array.isArray(q.keywords) ? q.keywords : q.keywords ? [q.keywords] : [];
    const plain = String(q.html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const wc = plain ? plain.split(/\s+/).length : 0;
    return {
      ...q,
      num: Number(q.num),
      day: Number(q.day) || 1,
      outline,
      keywords,
      wordCount: wc,
      readMinutes: Math.max(1, Math.ceil(wc / 160))
    };
  }

  const state = {
    view: "roadmap",
    progress: defaultProgress(),
    study: {
      dayFilter: "1",
      statusFilter: "all",
      search: "",
      activeNum: 1,
      recallMode: false,
      answerRevealed: true
    },
    flashcards: {
      dayFilter: "all",
      modeFilter: "all",
      index: 0,
      flipped: false,
      order: []
    },
    oral: {
      status: "setup",
      scope: "all",
      dayScope: "1",
      count: 2,
      minutes: 15,
      drawnNums: [],
      hintVisible: {},
      answerVisible: {},
      drafts: {},
      secondsLeft: 0,
      timerRunning: false,
      timerId: null
    },
    quiz: {
      dayFilter: "all",
      modeFilter: "all", // all | review
      limit: "20",       // 10 | 20 | all
      questions: [],
      index: 0,
      selected: null,
      revealed: false,
      correctCount: 0,
      answeredCount: 0,
      wrongItems: []     // [{ item, selected }]
    },
    customize: {
      tab: "theme",     // theme | questions | quiz
      selectedQNum: 1,
      selectedQuizId: BASE_PACK.quickQuiz?.[0]?.id || "qz_d1_01",
      statusMsg: ""
    }
  };

  state.progress = loadProgress();
  rebuildMergedData();
  state.flashcards.order = DATA.questions.map((q) => q.num);

  // ==================== SOFT 8-BIT AUDIO SFX ====================
  let audioCtx = null;
  function playTone(freq, durSec, type, gainVal) {
    if (!state.progress.settings.soundFx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainVal || 0.045, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durSec);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + durSec);
    } catch {
      // ignore audio blocks
    }
  }

  function isNativeIos() {
    return Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
  }

  function nativeHaptic(kind) {
    try {
      const h = window.Capacitor?.Plugins?.Haptics;
      if (!h) return;
      if (kind === "win") h.notification({ type: "SUCCESS" });
      else if (kind === "wrong") h.notification({ type: "ERROR" });
      else if (kind === "flip") h.impact({ style: "MEDIUM" });
      else h.impact({ style: "LIGHT" });
    } catch {
      // ignore if unavailable
    }
  }

  function sfxClick() { playTone(520, 0.045, "triangle", 0.03); nativeHaptic("light"); }
  function sfxFlip() { playTone(660, 0.06, "sine", 0.035); nativeHaptic("flip"); }
  function sfxWin() {
    playTone(523.25, 0.08, "triangle", 0.045);
    setTimeout(() => playTone(659.25, 0.08, "triangle", 0.045), 75);
    setTimeout(() => playTone(783.99, 0.14, "triangle", 0.05), 150);
    nativeHaptic("win");
  }
  function sfxWrong() { playTone(210, 0.13, "sawtooth", 0.025); nativeHaptic("wrong"); }

  let toastTimer = null;
  function showXpToast(text) {
    if (!state.progress.settings.showHud) return;
    const el = document.getElementById("xp-toast");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2000);
  }

  // ==================== HELPERS ====================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatOutlineHtml(raw) {
    const text = String(raw || "").trim();
    const colonIdx = text.indexOf(":");
    if (colonIdx > 0 && colonIdx <= 60) {
      const head = text.slice(0, colonIdx + 1);
      const rest = text.slice(colonIdx + 1);
      return `<strong>${escapeHtml(head)}</strong>${escapeHtml(rest)}`;
    }
    return escapeHtml(text);
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch {
      // ignore
    }
    updateHud();
  }

  function getQuestion(num) {
    return DATA.questions.find((q) => q.num === Number(num));
  }

  function getBaseQuestion(num) {
    return (BASE_PACK.questions || []).find((q) => q.num === Number(num));
  }

  function getDayInfo(dayNum) {
    return DATA.days.find((d) => d.day === Number(dayNum));
  }

  function getMastery(num) {
    return state.progress.mastery[num] || "unseen";
  }

  function formatTime(sec) {
    const s = Math.max(0, sec);
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function shuffle(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function enhanceAnswerHtml(rawHtml) {
    if (enhancedCache.has(rawHtml)) return enhancedCache.get(rawHtml);
    const wrapper = document.createElement("div");
    wrapper.innerHTML = rawHtml;
    wrapper.querySelectorAll("p, li").forEach((el) => {
      const txt = (el.textContent || "").trim();
      if (/^(VD|Ví dụ)\s*[:\-]/i.test(txt) && el.tagName === "P") el.classList.add("callout-vd");
      else if (/^Lưu ý\s*[:\-]?/i.test(txt) && el.tagName === "P") el.classList.add("callout-luuy");
    });
    const out = wrapper.innerHTML;
    enhancedCache.set(rawHtml, out);
    return out;
  }

  // Simple HTML <-> Editable plain/structured text helper for effortless editing
  function htmlToSimpleText(html) {
    return String(html || "")
      .replace(/<\/(p|div|h\d)>/gi, "\n")
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<\/li>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function simpleTextToHtml(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return "<p></p>";
    // If user pasted HTML tags like <table> or <img>, preserve directly
    if (/<(table|img|ul|ol|p|div|strong)\b/i.test(trimmed)) return trimmed;

    const lines = trimmed.split(/\r?\n/);
    let out = "";
    let inUl = false;
    for (const rawLine of lines) {
      const l = rawLine.trim();
      if (!l) {
        if (inUl) { out += "</ul>"; inUl = false; }
        continue;
      }
      if (/^[•\-*+]\s+/.test(l)) {
        if (!inUl) { out += "<ul>"; inUl = true; }
        const body = escapeHtml(l.replace(/^[•\-*+]\s+/, ""));
        out += `<li>${body}</li>`;
      } else {
        if (inUl) { out += "</ul>"; inUl = false; }
        const escaped = escapeHtml(l);
        if (/^(\d+\.|[IVX]+\.)\s/.test(l)) {
          out += `<p><strong>${escaped}</strong></p>`;
        } else {
          out += `<p>${escaped}</p>`;
        }
      }
    }
    if (inUl) out += "</ul>";
    return out;
  }

  // ==================== THEME & VISUAL SETTINGS ====================
  function applyVisualSettings() {
    const s = state.progress.settings;
    const root = document.documentElement;
    root.setAttribute("data-preset", s.preset || "sunset");

    const baseBg = s.preset === "daybreak" ? "255, 249, 244" : s.preset === "midnight" ? "15, 23, 48" : "34, 15, 62";
    root.style.setProperty("--surface", `rgba(${baseBg}, ${s.cardOpacity})`);

    if (s.customPrimary) {
      root.style.setProperty("--primary", s.customPrimary);
      root.style.setProperty("--primary-hover", s.customPrimary);
      root.style.setProperty("--primary-soft", `${s.customPrimary}29`);
    } else {
      root.style.removeProperty("--primary");
      root.style.removeProperty("--primary-hover");
      root.style.removeProperty("--primary-soft");
    }

    root.style.setProperty("--font-size-read", `${s.fontSize}px`);
    root.style.setProperty("--line-height-read", `${s.lineHeight}`);
    root.style.setProperty("--radius", `${s.radius}px`);
    root.style.setProperty("--radius-sm", `${Math.max(0, s.radius - 2)}px`);
    root.style.setProperty("--anim-dur", `${s.animDur}ms`);
    root.classList.toggle("no-motion", Number(s.animDur) === 0);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", s.preset === "daybreak" ? "#7654a8" : s.preset === "midnight" ? "#0f1738" : "#240a48");
    }

    const themeBtn = document.getElementById("theme-btn");
    if (themeBtn) {
      const label = s.preset === "sunset" ? "🌅 Hoàng hôn" : s.preset === "midnight" ? "🌌 Đêm sao" : "☀️ Ban mai";
      themeBtn.textContent = label;
    }

    if (window.CPQT_PIXEL_BG) {
      window.CPQT_PIXEL_BG.update({
        preset: s.preset,
        animated: Boolean(s.pixelMotion),
        speed: Number(s.skySpeed) || 1
      });
    }

    // Native iOS Status Bar adaptation
    try {
      const sb = window.Capacitor?.Plugins?.StatusBar;
      if (sb) {
        sb.setOverlaysWebView({ overlay: true });
        sb.setStyle({ style: s.preset === "daybreak" ? "LIGHT" : "DARK" });
      }
    } catch {
      // ignore
    }
  }

  function cyclePreset() {
    const order = ["sunset", "midnight", "daybreak"];
    const curr = state.progress.settings.preset || "sunset";
    state.progress.settings.preset = order[(order.indexOf(curr) + 1) % order.length];
    state.progress.settings.customPrimary = "";
    sfxClick();
    applyVisualSettings();
    saveProgress();
    if (state.view === "customize") render(false);
  }

  function computeStats() {
    const total = DATA.questions.length;
    let mastered = 0;
    let vague = 0;
    DATA.questions.forEach((q) => {
      const m = getMastery(q.num);
      if (m === "mastered") mastered += 1;
      else if (m === "vague") vague += 1;
    });
    const quizCorrect = Object.values(state.progress.quizAnswers).filter((x) => x.correct).length;
    const xp = mastered * 10 + quizCorrect * 5;
    const level = Math.min(10, Math.floor(xp / 150) + 1);
    const rank = LEVEL_TITLES[level - 1] || "TẬP SỰ";
    const pct = total ? Math.round((mastered / total) * 100) : 0;
    return { total, mastered, vague, unseen: total - mastered - vague, pct, xp, level, rank, quizCorrect };
  }

  function updateHud() {
    const st = computeStats();
    const hudBox = document.getElementById("hud-box");
    if (hudBox) hudBox.style.display = state.progress.settings.showHud ? "" : "none";

    const lvEl = document.getElementById("sb-level");
    const pctEl = document.getElementById("sb-mastered-pct");
    const barEl = document.getElementById("sb-mastered-bar");
    const legEl = document.getElementById("sb-legend");
    const mobTitle = document.getElementById("mobile-hud-title");

    if (lvEl) lvEl.textContent = `LV.${st.level} · ${st.rank}`;
    if (pctEl) pctEl.textContent = `${st.pct}%`;
    if (barEl) barEl.style.width = `${st.pct}%`;
    if (legEl) legEl.textContent = `${st.mastered}/${st.total} đã thuộc · ${st.xp} XP`;
    if (mobTitle) mobTitle.textContent = state.progress.settings.showHud ? `CPQT · LV.${st.level}` : "CPQT QUEST";
  }

  const VIEW_ORDER = ["roadmap", "study", "flashcards", "oral", "quiz", "customize"];
  const activeTransitions = new WeakMap();

  function getSlideVectors(styleMode, dir) {
    const sign = dir === "backward" ? -1 : 1;
    if (styleMode === "dissolve") {
      return {
        inStart: { transform: "scale(1.025)", opacity: "0" },
        outEnd: { transform: "scale(0.975)", opacity: "0" }
      };
    }
    if (styleMode === "vertical") {
      return {
        inStart: { transform: `translate3d(0, ${sign * 44}px, 0)`, opacity: "0" },
        outEnd: { transform: `translate3d(0, ${-sign * 44}px, 0)`, opacity: "0" }
      };
    }
    // Default "push": true Canva side-by-side slide push with 4% gap -> zero overlap
    return {
      inStart: { transform: `translate3d(${sign * 104}%, 0, 0)`, opacity: "0.95" },
      outEnd: { transform: `translate3d(${-sign * 104}%, 0, 0)`, opacity: "0.95" }
    };
  }

  function runCanvaSlide(stageEl, paneClass, incomingHtml, direction, onMount) {
    const animDur = Number(state.progress.settings.animDur) || 0;
    const styleMode = state.progress.settings.animStyle || "push";

    const prevState = activeTransitions.get(stageEl);
    if (prevState) {
      clearTimeout(prevState.timer);
      cancelAnimationFrame(prevState.raf1);
      cancelAnimationFrame(prevState.raf2);
    }

    stageEl.querySelectorAll(`.${paneClass}.is-outgoing`).forEach((el) => el.remove());
    const oldPane = stageEl.querySelector(`.${paneClass}.is-incoming`);

    if ((direction !== "forward" && direction !== "backward") || animDur <= 0 || !oldPane) {
      stageEl.classList.remove("is-transitioning");
      stageEl.innerHTML = `<div class="${paneClass} is-incoming is-settled">${incomingHtml}</div>`;
      onMount();
      return;
    }

    const vec = getSlideVectors(styleMode, direction);

    oldPane.classList.remove("is-incoming", "is-settled", "slide-transition");
    oldPane.classList.add("is-outgoing");
    oldPane.style.transform = "translate3d(0, 0, 0)";
    oldPane.style.opacity = "1";
    stripIds(oldPane);

    const newPane = document.createElement("div");
    newPane.className = `${paneClass} is-incoming`;
    newPane.style.transform = vec.inStart.transform;
    newPane.style.opacity = vec.inStart.opacity;
    newPane.innerHTML = incomingHtml;
    stageEl.appendChild(newPane);

    // Mount event handlers immediately so interaction feels instant
    onMount();

    // Force layout flush for incoming pane before frame 1 without animating height
    void newPane.offsetWidth;
    stageEl.classList.add("is-transitioning");

    const tState = { raf1: 0, raf2: 0, timer: 0 };
    activeTransitions.set(stageEl, tState);

    // Double-rAF guarantees DOM parse & layout are complete BEFORE frame 1 of the slide
    tState.raf1 = requestAnimationFrame(() => {
      tState.raf2 = requestAnimationFrame(() => {
        oldPane.classList.add("slide-transition");
        newPane.classList.add("slide-transition");
        oldPane.style.transform = vec.outEnd.transform;
        oldPane.style.opacity = vec.outEnd.opacity;
        newPane.style.transform = "translate3d(0, 0, 0)";
        newPane.style.opacity = "1";

        tState.timer = setTimeout(() => {
          oldPane.remove();
          newPane.classList.remove("slide-transition");
          newPane.classList.add("is-settled");
          newPane.style.transform = "";
          newPane.style.opacity = "";
          stageEl.classList.remove("is-transitioning");
          activeTransitions.delete(stageEl);
        }, animDur + 40);
      });
    });
  }

  const BOTTOM_VIEWS = ["roadmap", "study", "flashcards", "oral", "customize"];
  let pillGlideTimer = null;

  function updateLiquidPills(animate) {
    requestAnimationFrame(() => {
      const navPill = document.getElementById("nav-liquid-pill");
      const activeNav = document.querySelector("#nav-list .nav-btn.active");
      if (navPill && activeNav && activeNav.offsetHeight > 0) {
        if (!animate) navPill.style.transition = "none";
        navPill.style.transform = `translate3d(0, ${activeNav.offsetTop}px, 0)`;
        navPill.style.height = `${activeNav.offsetHeight}px`;
        if (!animate) {
          void navPill.offsetWidth;
          navPill.style.transition = "";
        }
      }

      const bottomPill = document.getElementById("bottom-liquid-pill");
      if (bottomPill) {
        const bIdx = BOTTOM_VIEWS.indexOf(state.view);
        if (bIdx >= 0) {
          bottomPill.style.opacity = "1";
          if (!animate) bottomPill.style.transition = "none";
          bottomPill.style.setProperty("--tab-idx", String(bIdx));
          if (!animate) {
            void bottomPill.offsetWidth;
            bottomPill.style.transition = "";
          }
        } else {
          bottomPill.style.opacity = "0";
        }
      }

      if (animate) {
        clearTimeout(pillGlideTimer);
        navPill?.classList.add("is-gliding");
        bottomPill?.classList.add("is-gliding");
        pillGlideTimer = setTimeout(() => {
          navPill?.classList.remove("is-gliding");
          bottomPill?.classList.remove("is-gliding");
        }, 260);
      }

      updateCustomizePill(false);
    });
  }

  let czGlideTimer = null;
  function updateCustomizePill(animate) {
    const czPill = document.getElementById("cz-liquid-pill");
    const activeSub = document.querySelector("#cz-subtabs .subtab-btn.active");
    if (czPill && activeSub && activeSub.offsetWidth > 0) {
      if (!animate) czPill.style.transition = "none";
      czPill.style.transform = `translate3d(${activeSub.offsetLeft}px, ${activeSub.offsetTop}px, 0)`;
      czPill.style.width = `${activeSub.offsetWidth}px`;
      czPill.style.height = `${activeSub.offsetHeight}px`;
      if (!animate) {
        void czPill.offsetWidth;
        czPill.style.transition = "";
      } else {
        clearTimeout(czGlideTimer);
        czPill.classList.add("is-gliding");
        czGlideTimer = setTimeout(() => czPill.classList.remove("is-gliding"), 260);
      }
    }
  }

  function setView(viewName, opts) {
    const prevView = state.view;
    const prevIdx = VIEW_ORDER.indexOf(prevView);
    const nextIdx = VIEW_ORDER.indexOf(viewName);
    const dir = prevView === viewName ? false : nextIdx >= prevIdx ? "forward" : "backward";

    state.view = viewName;
    if (opts) {
      if (opts.dayFilter !== undefined) state.study.dayFilter = String(opts.dayFilter);
      if (opts.activeNum !== undefined) {
        state.study.activeNum = Number(opts.activeNum);
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
      }
      if (opts.quizDay !== undefined) {
        state.quiz.dayFilter = String(opts.quizDay);
        buildQuiz();
      }
      if (opts.customizeTab !== undefined) {
        state.customize.tab = opts.customizeTab;
      }
      if (opts.customizeQNum !== undefined) {
        state.customize.tab = "questions";
        state.customize.selectedQNum = Number(opts.customizeQNum);
      }
    }

    document.querySelectorAll(".nav-btn, .bottom-tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.getElementById("mobile-quiz-btn")?.classList.toggle("active", viewName === "quiz");
    updateLiquidPills(true);
    closeMobileMenu();
    if (window.scrollY > 8) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    render(dir);
  }

  function openMobileMenu() {
    document.getElementById("sidebar")?.classList.add("open");
    document.getElementById("backdrop")?.classList.add("open");
    updateLiquidPills(false);
  }

  function closeMobileMenu() {
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("backdrop")?.classList.remove("open");
  }

  // ==================== VIEW 1: 10-DAY ROADMAP ====================
  function renderRoadmap() {
    const st = computeStats();
    const lastQ = getQuestion(state.progress.lastQuestionNum) || DATA.questions[0];

    const daysHtml = DATA.days
      .map((d) => {
        const dayQuestions = DATA.questions.filter((q) => q.day === d.day);
        const dayQuizCount = DATA.quickQuiz.filter((x) => x.day === d.day).length;
        const dayMastered = dayQuestions.filter((q) => getMastery(q.num) === "mastered").length;
        const dayVague = dayQuestions.filter((q) => getMastery(q.num) === "vague").length;
        const pct = dayQuestions.length ? Math.round((dayMastered / dayQuestions.length) * 100) : 0;
        const firstNum = dayQuestions[0]?.num || 1;
        const lastNum = dayQuestions[dayQuestions.length - 1]?.num || 1;

        return `
          <div class="card day-card">
            <div>
              <div class="day-card-top">
                <div>
                  <h3 class="day-title">${escapeHtml(d.title)}</h3>
                  <p class="day-sub">${escapeHtml(d.subtitle)} · Câu ${firstNum}–${lastNum} (${dayQuestions.length} câu)</p>
                </div>
                <span class="badge ${pct === 100 ? "badge-success" : dayMastered > 0 ? "badge-primary" : ""}">
                  ${dayMastered}/${dayQuestions.length} thuộc
                </span>
              </div>

              <div class="meter-track" style="margin:11px 0;">
                <div class="meter-fill" style="width:${pct}%"></div>
              </div>

              <div class="day-tip">
                💡 <strong>Mẹo ngày ${d.day}:</strong> ${escapeHtml(d.tip)}
              </div>
            </div>

            <div class="day-actions">
              <button class="btn btn-primary btn-sm" data-open-day="${d.day}" data-first-q="${firstNum}">
                📖 Vào học
              </button>
              <button class="btn btn-outline btn-sm" data-fc-day="${d.day}">
                🗂️ Thẻ lật
              </button>
              <button class="btn btn-soft btn-sm" data-quiz-day="${d.day}">
                ⚡ Test ${dayQuizCount} câu
              </button>
              ${dayVague > 0 ? `<span class="badge badge-warning">${dayVague} mơ hồ</span>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="hero-banner">
        <div style="max-width:650px;">
          <div class="badge badge-primary" style="margin-bottom:8px;">
            ⚔️ ${st.rank} · LV.${st.level} · ${st.xp} XP
          </div>
          <h1 class="page-title">Lộ trình 10 ngày chinh phục Công pháp quốc tế</h1>
          <p class="page-sub">${st.total} câu hỏi chuẩn vấn đáp ĐH Luật Hà Nội — học từng chặng, tích XP và tùy biến mọi câu hỏi theo ý bạn.</p>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; min-width:215px;">
          <button class="btn btn-primary" id="hero-continue-btn">
            ▶ Tiếp tục: Câu ${lastQ?.num || 1} (Ngày ${lastQ?.day || 1})
          </button>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-outline btn-sm" id="hero-oral-btn" style="flex:1;">🎙️ Thi Vấn đáp</button>
            <button class="btn btn-outline btn-sm" id="hero-custom-btn" style="flex:1;">🎛️ Tinh chỉnh</button>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-label">Đã thuộc lòng</div>
          <div class="kpi-value" style="color:var(--success)">${st.mastered} / ${st.total}</div>
          <div class="page-sub">Hoàn thành ${st.pct}%</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Còn mơ hồ</div>
          <div class="kpi-value" style="color:var(--warning)">${st.vague}</div>
          <div class="page-sub">Chưa học: ${st.unseen} câu</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Gắn sao ⭐</div>
          <div class="kpi-value">${state.progress.starred.length}</div>
          <div class="page-sub">Câu cần ưu tiên</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-label">Test nhanh</div>
          <div class="kpi-value">${st.quizCorrect} / ${DATA.quickQuiz.length}</div>
          <div class="page-sub">Câu trả lời đúng</div>
        </div>
      </div>

      <div class="days-grid">${daysHtml}</div>
    `;
  }

  // ==================== VIEW 2: STUDY ====================
  function getFilteredStudyQuestions() {
    const qText = state.study.search.trim().toLowerCase();
    return DATA.questions.filter((item) => {
      if (state.study.dayFilter !== "all" && item.day !== Number(state.study.dayFilter)) return false;
      const m = getMastery(item.num);
      if (state.study.statusFilter === "starred" && !state.progress.starred.includes(item.num)) return false;
      if (["unseen", "vague", "mastered"].includes(state.study.statusFilter) && m !== state.study.statusFilter) return false;
      if (qText) {
        const hay = (item.title + " " + item.outline.join(" ") + " " + item.keywords.join(" ")).toLowerCase();
        if (!hay.includes(qText)) return false;
      }
      return true;
    });
  }

  function renderStudyBody() {
    const list = getFilteredStudyQuestions();
    if (list.length === 0) {
      return `
        <div class="card" style="text-align:center; padding:38px 20px;">
          <p style="margin-top:0;">Không có câu hỏi nào phù hợp bộ lọc hiện tại.</p>
          <button class="btn btn-primary" id="study-reset-filters">Hiển thị lại câu hỏi</button>
        </div>
      `;
    }

    let current = list.find((q) => q.num === state.study.activeNum);
    if (!current) {
      current = list[0];
      state.study.activeNum = current.num;
    }

    const currIdx = list.findIndex((q) => q.num === current.num);
    const currMastery = getMastery(current.num);
    const isStarred = state.progress.starred.includes(current.num);
    const dayObj = getDayInfo(current.day);

    const listHtml = list
      .map((item) => {
        const m = getMastery(item.num);
        const starred = state.progress.starred.includes(item.num);
        const shortTitle = item.title.replace(/^Câu\s+\d+:\s*/, "");
        return `
          <button class="q-nav-item ${item.num === current.num ? "active" : ""}" data-select-q="${item.num}">
            <span class="status-dot ${m}"></span>
            <span>
              <strong>Câu ${item.num}</strong>${starred ? " ⭐" : ""}: ${escapeHtml(shortTitle.length > 64 ? shortTitle.slice(0, 61) + "..." : shortTitle)}
            </span>
          </button>
        `;
      })
      .join("");

    const showAnswer = !state.study.recallMode || state.study.answerRevealed;
    const enhancedHtml = showAnswer ? enhanceAnswerHtml(current.html) : "";

    return `
      <div class="study-layout">
        <div class="q-sidebar" aria-label="Danh sách câu hỏi">
          <div style="font-size:0.78rem; font-weight:750; color:var(--text-soft); padding:4px 8px;">
            Hiển thị ${list.length} câu · Chấm xanh = thuộc
          </div>
          ${listHtml}
        </div>

        <div class="reader-stage" id="reader-stage">
          <div class="reader-pane is-incoming">
            ${renderStudyReaderCard(current, currIdx, list.length, currMastery, isStarred, dayObj, showAnswer, enhancedHtml)}
          </div>
        </div>
      </div>
    `;
  }

  function renderStudyReaderCard(current, currIdx, totalLen, currMastery, isStarred, dayObj, showAnswer, enhancedHtml) {
    return `
      <article class="study-reader">
          <div class="reader-meta">
            <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
              <span class="badge badge-primary">Ngày ${current.day}</span>
              <span class="badge">${escapeHtml(current.type)}</span>
              <span class="badge">~${current.readMinutes} phút</span>
              ${current.isEdited || current.isCustom ? `<span class="badge badge-warning">✏️ Đã sửa</span>` : ""}
              ${
                currMastery === "mastered"
                  ? `<span class="badge badge-success">✓ Đã thuộc</span>`
                  : currMastery === "vague"
                  ? `<span class="badge badge-warning">🤔 Mơ hồ</span>`
                  : ""
              }
            </div>

            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn btn-sm btn-outline" id="study-edit-this" data-edit-q="${current.num}" title="Sửa câu hỏi & đáp án này">
                ✏️ Sửa câu này
              </button>
              <button class="btn btn-sm ${isStarred ? "btn-warning" : "btn-outline"}" id="study-star-btn">
                ${isStarred ? "⭐ Đã lưu" : "☆ Lưu"}
              </button>
              <button class="btn btn-sm ${state.study.recallMode ? "btn-primary" : "btn-outline"}" id="study-recall-toggle">
                ${state.study.recallMode ? "🧠 Tự nhẩm: BẬT" : "🧠 Tự nhẩm"}
              </button>
            </div>
          </div>

          <h2 class="reader-title">${escapeHtml(current.title)}</h2>

          <div class="memory-box">
            <div class="memory-box-title">
              <span>⚡ Khung ý 30 giây</span>
              <span style="font-size:0.78rem; font-weight:600; color:var(--text-soft);">${escapeHtml(dayObj?.subtitle || "")}</span>
            </div>
            <ul class="outline-list">
              ${current.outline.map((o) => `<li>${formatOutlineHtml(o)}</li>`).join("")}
            </ul>
            ${
              current.keywords.length
                ? `<div class="kw-row">
                    <span style="font-size:0.77rem; font-weight:750; color:var(--text-soft); align-self:center;">Từ khóa:</span>
                    ${current.keywords.map((k) => `<span class="badge badge-primary">${escapeHtml(k)}</span>`).join("")}
                  </div>`
                : ""
            }
          </div>

          ${
            showAnswer
              ? `<div class="answer-rich anim-soft-reveal" id="answer-rich-box">${enhancedHtml}</div>`
              : `
                <div class="recall-curtain anim-soft-reveal">
                  <p style="margin-top:0; font-weight:700;">🧠 Tự nhẩm theo khung ý 30 giây ở trên trước khi xem đáp án!</p>
                  <button class="btn btn-primary" id="study-reveal-btn">👁️ Mở đáp án chi tiết</button>
                </div>
              `
          }

          <div class="study-footer-bar">
            <div class="mastery-pills">
              <button class="btn btn-sm ${currMastery === "unseen" ? "btn-primary" : "btn-outline"}" data-set-mastery="unseen">Chưa thuộc</button>
              <button class="btn btn-sm ${currMastery === "vague" ? "btn-warning" : "btn-outline"}" data-set-mastery="vague">🤔 Mơ hồ</button>
              <button class="btn btn-sm ${currMastery === "mastered" ? "btn-success" : "btn-outline"}" data-set-mastery="mastered">✅ Thuộc (+10 XP) &amp; Tiếp</button>
            </div>

            <div style="display:flex; gap:8px;">
              <button class="btn btn-sm btn-outline" id="study-prev-btn" ${currIdx <= 0 ? "disabled" : ""}>← Trước</button>
              <button class="btn btn-sm btn-outline" id="study-next-btn" ${currIdx >= totalLen - 1 ? "disabled" : ""}>Tiếp →</button>
            </div>
          </div>
        </article>
    `;
  }

  function renderStudy() {
    const dayOpts = DATA.days
      .map((d) => `<option value="${d.day}" ${state.study.dayFilter === String(d.day) ? "selected" : ""}>Ngày ${d.day}: Câu ${d.range[0]}–${d.range[d.range.length - 1]}</option>`)
      .join("");

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Học thuộc bộ câu hỏi chuẩn</h1>
          <p class="page-sub">Chọn ngày, bật "Tự nhẩm" để luyện Active Recall hoặc bấm "✏️ Sửa câu này" để tùy biến nội dung.</p>
        </div>
      </div>

      <div class="toolbar">
        <select class="select" id="study-day-filter">
          <option value="all" ${state.study.dayFilter === "all" ? "selected" : ""}>Tất cả 10 ngày (${DATA.questions.length} câu)</option>
          ${dayOpts}
        </select>

        <select class="select" id="study-status-filter">
          <option value="all" ${state.study.statusFilter === "all" ? "selected" : ""}>Mọi trạng thái</option>
          <option value="unseen" ${state.study.statusFilter === "unseen" ? "selected" : ""}>Chưa thuộc</option>
          <option value="vague" ${state.study.statusFilter === "vague" ? "selected" : ""}>Còn mơ hồ</option>
          <option value="mastered" ${state.study.statusFilter === "mastered" ? "selected" : ""}>Đã thuộc lòng</option>
          <option value="starred" ${state.study.statusFilter === "starred" ? "selected" : ""}>Đã gắn sao ⭐</option>
        </select>

        <input type="search" class="input" id="study-search-input" placeholder="Tìm nhanh câu hỏi hoặc từ khóa..." value="${escapeHtml(state.study.search)}" />
      </div>

      <div id="study-body">${renderStudyBody()}</div>
    `;
  }

  // ==================== VIEW 3: FLASHCARDS ====================
  function getFilteredFlashcards() {
    return state.flashcards.order
      .map((num) => getQuestion(num))
      .filter((q) => {
        if (!q) return false;
        if (state.flashcards.dayFilter !== "all" && q.day !== Number(state.flashcards.dayFilter)) return false;
        if (state.flashcards.modeFilter === "unmastered" && getMastery(q.num) === "mastered") return false;
        if (state.flashcards.modeFilter === "vague" && getMastery(q.num) !== "vague") return false;
        if (state.flashcards.modeFilter === "starred" && !state.progress.starred.includes(q.num)) return false;
        return true;
      });
  }

  function renderFlashcardBody() {
    const cards = getFilteredFlashcards();
    if (state.flashcards.index >= cards.length) state.flashcards.index = Math.max(0, cards.length - 1);

    if (cards.length === 0) {
      return `
        <div class="card" style="text-align:center; padding:40px 20px;">
          <p style="margin-top:0;">Không có thẻ nào trong bộ lọc này.</p>
          <button class="btn btn-primary" id="fc-reset-btn">Xem tất cả thẻ</button>
        </div>
      `;
    }

    const q = cards[state.flashcards.index];
    const m = getMastery(q.num);

    return `
      <div class="fc-wrap">
        <div style="text-align:center; color:var(--text-soft); font-size:0.9rem;">
          Thẻ <strong>${state.flashcards.index + 1} / ${cards.length}</strong> · Ngày ${q.day}
          ${m === "mastered" ? ` · <span class="badge badge-success">✓ Đã thuộc</span>` : m === "vague" ? ` · <span class="badge badge-warning">🤔 Mơ hồ</span>` : ""}
        </div>

        <div class="fc-stage">
          <div class="fc-card ${state.flashcards.flipped ? "flipped" : ""}" id="fc-card-el" tabindex="0">
            <div class="fc-face">
              <div style="display:flex; justify-content:space-between; gap:8px;">
                <span class="badge badge-primary">Câu ${q.num} · Ngày ${q.day}</span>
                <span class="badge">${escapeHtml(q.type)}</span>
              </div>
              <div class="fc-front-title">${escapeHtml(q.title)}</div>
              <div style="text-align:center; font-size:0.82rem; color:var(--text-soft);">Chạm để lật · Vuốt trái/phải để đổi thẻ</div>
            </div>

            <div class="fc-face fc-back">
              <div style="display:flex; justify-content:space-between; gap:8px; margin-bottom:10px;">
                <span class="badge badge-primary">Khung ý — Câu ${q.num}</span>
                <button class="btn btn-sm btn-outline" id="fc-open-full" data-fc-q="${q.num}">Mở bài đầy đủ ↗</button>
              </div>
              <ul class="outline-list">
                ${q.outline.map((o) => `<li>${formatOutlineHtml(o)}</li>`).join("")}
              </ul>
              ${
                q.keywords.length
                  ? `<div class="kw-row">${q.keywords.map((k) => `<span class="badge badge-primary">${escapeHtml(k)}</span>`).join("")}</div>`
                  : ""
              }
            </div>
          </div>
        </div>

        <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:10px;">
          <button class="btn btn-outline" id="fc-prev-btn" ${state.flashcards.index === 0 ? "disabled" : ""}>← Trước</button>
          <button class="btn btn-warning" id="fc-vague-btn">🤔 Mơ hồ</button>
          <button class="btn btn-success" id="fc-master-btn">✅ Thuộc (+10 XP)</button>
          <button class="btn btn-outline" id="fc-next-btn" ${state.flashcards.index >= cards.length - 1 ? "disabled" : ""}>Tiếp →</button>
        </div>
      </div>
    `;
  }

  function renderFlashcards() {
    const dayOpts = DATA.days
      .map((d) => `<option value="${d.day}" ${state.flashcards.dayFilter === String(d.day) ? "selected" : ""}>Ngày ${d.day}</option>`)
      .join("");

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Thẻ lật khung ý 60fps</h1>
          <p class="page-sub">Nhìn câu hỏi → tự nhẩm sườn ý → lật thẻ kiểm tra (hỗ trợ chạm/vuốt trên điện thoại và Space/←/→).</p>
        </div>
      </div>

      <div class="toolbar">
        <select class="select" id="fc-day-filter">
          <option value="all" ${state.flashcards.dayFilter === "all" ? "selected" : ""}>Tất cả 10 ngày</option>
          ${dayOpts}
        </select>
        <select class="select" id="fc-mode-filter">
          <option value="all" ${state.flashcards.modeFilter === "all" ? "selected" : ""}>Tất cả thẻ</option>
          <option value="unmastered" ${state.flashcards.modeFilter === "unmastered" ? "selected" : ""}>Chưa thuộc</option>
          <option value="vague" ${state.flashcards.modeFilter === "vague" ? "selected" : ""}>Chỉ câu mơ hồ 🤔</option>
          <option value="starred" ${state.flashcards.modeFilter === "starred" ? "selected" : ""}>Gắn sao ⭐</option>
        </select>
        <button class="btn btn-outline btn-sm" id="fc-shuffle-btn">🔀 Xáo trộn</button>
      </div>

      <div class="sub-stage" id="fc-sub-stage">
        <div class="sub-pane is-incoming is-settled">${renderFlashcardBody()}</div>
      </div>
    `;
  }

  // ==================== VIEW 4: ORAL EXAM ====================
  function stopOralTimer() {
    if (state.oral.timerId) {
      clearInterval(state.oral.timerId);
      state.oral.timerId = null;
    }
    state.oral.timerRunning = false;
  }

  function startOralDraw() {
    let pool = DATA.questions.slice();
    if (state.oral.scope === "weak") {
      pool = pool.filter((q) => getMastery(q.num) !== "mastered");
      if (pool.length === 0) pool = DATA.questions.slice();
    } else if (state.oral.scope === "day") {
      pool = pool.filter((q) => q.day === Number(state.oral.dayScope));
    }

    const drawn = shuffle(pool).slice(0, Math.min(state.oral.count, pool.length));
    stopOralTimer();
    state.oral.drawnNums = drawn.map((q) => q.num);
    state.oral.hintVisible = {};
    state.oral.answerVisible = {};
    state.oral.drafts = {};
    state.oral.secondsLeft = state.oral.minutes * 60;
    state.oral.status = "active";
    state.oral.timerRunning = true;

    state.oral.timerId = setInterval(() => {
      if (!state.oral.timerRunning) return;
      state.oral.secondsLeft -= 1;
      const pill = document.getElementById("oral-timer-pill");
      if (state.oral.secondsLeft <= 0) {
        stopOralTimer();
        if (pill) {
          pill.textContent = "⏰ Hết giờ!";
          pill.classList.add("urgent");
        }
        sfxWin();
        showXpToast("⏰ Hết giờ chuẩn bị — Bắt đầu trình bày!");
        return;
      }
      if (pill) {
        pill.textContent = `⏱️ ${formatTime(state.oral.secondsLeft)}`;
        pill.classList.toggle("urgent", state.oral.secondsLeft <= 60);
      }
    }, 1000);

    sfxWin();
    render("forward");
  }

  function renderOral() {
    if (state.oral.status === "setup") {
      const dayOpts = DATA.days
        .map((d) => `<option value="${d.day}" ${state.oral.dayScope === String(d.day) ? "selected" : ""}>Ngày ${d.day}</option>`)
        .join("");

      const histHtml = state.progress.oralHistory.length
        ? `
          <div class="card" style="margin-top:18px;">
            <h3 style="margin-top:0;">Lịch sử bốc đề gần đây</h3>
            <ul class="outline-list">
              ${state.progress.oralHistory
                .map((h) => {
                  const noteEntries = h.notes ? Object.entries(h.notes) : [];
                  const notesHtml = noteEntries.length
                    ? `<details class="oral-notes-details"><summary>Xem dàn ý nháp (${noteEntries.length} câu)</summary><ul class="outline-list" style="margin-top:6px;">${noteEntries
                        .map(([n, txt]) => `<li><strong>Câu ${escapeHtml(n)}:</strong> ${escapeHtml(txt)}</li>`)
                        .join("")}</ul></details>`
                    : "";
                  return `<li><strong>${escapeHtml(h.date)}</strong> — Bốc Câu ${h.nums.join(", ")} · Đạt ${h.masteredCount}/${h.total}${notesHtml}</li>`;
                })
                .join("")}
            </ul>
          </div>
        `
        : "";

      return `
        <div class="page-head">
          <div>
            <h1 class="page-title">Đấu trường Vấn đáp (Giả lập phòng thi)</h1>
            <p class="page-sub">Bốc thăm ngẫu nhiên đề thi, bấm giờ chuẩn bị dàn ý và tự chấm điểm.</p>
          </div>
        </div>

        <div class="card" style="max-width:600px;">
          <div style="display:grid; gap:13px; margin-bottom:18px;">
            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Nguồn bốc thăm</label>
              <select class="select" id="oral-scope">
                <option value="all" ${state.oral.scope === "all" ? "selected" : ""}>Toàn bộ (${DATA.questions.length} câu)</option>
                <option value="weak" ${state.oral.scope === "weak" ? "selected" : ""}>Ưu tiên câu chưa thuộc / mơ hồ</option>
                <option value="day" ${state.oral.scope === "day" ? "selected" : ""}>Chỉ 1 ngày cụ thể</option>
              </select>
            </div>
            ${
              state.oral.scope === "day"
                ? `<div><label style="display:block; font-weight:700; margin-bottom:5px;">Chọn ngày</label><select class="select" id="oral-day-scope">${dayOpts}</select></div>`
                : ""
            }
            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Số câu trong phiếu</label>
              <select class="select" id="oral-count">
                <option value="1" ${state.oral.count === 1 ? "selected" : ""}>1 câu (Nhanh)</option>
                <option value="2" ${state.oral.count === 2 ? "selected" : ""}>2 câu (Chuẩn thi vấn đáp)</option>
                <option value="3" ${state.oral.count === 3 ? "selected" : ""}>3 câu (Thử thách)</option>
              </select>
            </div>
            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Thời gian chuẩn bị</label>
              <select class="select" id="oral-minutes">
                <option value="10" ${state.oral.minutes === 10 ? "selected" : ""}>10 phút</option>
                <option value="15" ${state.oral.minutes === 15 ? "selected" : ""}>15 phút (Chuẩn)</option>
                <option value="20" ${state.oral.minutes === 20 ? "selected" : ""}>20 phút</option>
              </select>
            </div>
          </div>
          <button class="btn btn-primary" id="oral-draw-btn">🎲 Bốc đề ngẫu nhiên</button>
        </div>
        ${histHtml}
      `;
    }

    const cardsHtml = state.oral.drawnNums
      .map((num, idx) => {
        const q = getQuestion(num);
        if (!q) return "";
        const hintOpen = Boolean(state.oral.hintVisible[num]);
        const ansOpen = Boolean(state.oral.answerVisible[num]);
        const m = getMastery(num);

        return `
          <div class="card" style="margin-bottom:16px;">
            <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
              <span class="badge badge-primary">Đề ${idx + 1} · Câu ${q.num} (Ngày ${q.day})</span>
              <div style="display:flex; gap:6px;">
                <button class="btn btn-sm ${m === "vague" ? "btn-warning" : "btn-outline"}" data-oral-rate="vague" data-qnum="${num}">🤔 Chưa chắc</button>
                <button class="btn btn-sm ${m === "mastered" ? "btn-success" : "btn-outline"}" data-oral-rate="mastered" data-qnum="${num}">✅ Đạt (+10 XP)</button>
              </div>
            </div>
            <h3 style="margin:0 0 12px; font-size:1.12rem;">${escapeHtml(q.title)}</h3>
            <textarea class="textarea" rows="3" data-oral-draft="${num}" placeholder="Gạch nhanh dàn ý trả lời vấn đáp...">${escapeHtml(state.oral.drafts[num] || "")}</textarea>
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:11px;">
              <button class="btn btn-sm btn-outline" data-oral-hint="${num}">${hintOpen ? "Ẩn khung ý" : "💡 Gợi ý khung ý"}</button>
              <button class="btn btn-sm btn-primary" data-oral-ans="${num}">${ansOpen ? "Ẩn đáp án" : "👁️ Xem đáp án chuẩn"}</button>
            </div>
            ${
              hintOpen
                ? `<div class="memory-box" style="margin-top:12px; margin-bottom:0;"><ul class="outline-list">${q.outline.map((o) => `<li>${formatOutlineHtml(o)}</li>`).join("")}</ul></div>`
                : ""
            }
            ${
              ansOpen
                ? `<div class="answer-rich" style="margin-top:14px; padding-top:14px; border-top:2px solid var(--border);">${enhanceAnswerHtml(q.html)}</div>`
                : ""
            }
          </div>
        `;
      })
      .join("");

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Phiếu thi Vấn đáp</h1>
          <p class="page-sub">Tự trình bày thành lời trước khi bấm mở đáp án chuẩn.</p>
        </div>
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap;">
          <div class="oral-timer ${state.oral.secondsLeft <= 60 ? "urgent" : ""}" id="oral-timer-pill">⏱️ ${formatTime(state.oral.secondsLeft)}</div>
          <button class="btn btn-outline btn-sm" id="oral-finish-btn">Lưu &amp; Bốc lại</button>
        </div>
      </div>
      ${cardsHtml}
    `;
  }

  // ==================== VIEW 5: QUICK QUIZ ====================
  function buildQuiz(customPool) {
    let pool = Array.isArray(customPool)
      ? customPool.slice()
      : DATA.quickQuiz.filter((x) => state.quiz.dayFilter === "all" || x.day === Number(state.quiz.dayFilter));
    if (!Array.isArray(customPool) && state.quiz.modeFilter === "review") {
      pool = pool.filter((x) => !state.progress.quizAnswers[x.id]?.correct);
    }
    let mixed = shuffle(pool);
    const lim = Number(state.quiz.limit);
    if (!Array.isArray(customPool) && lim > 0) {
      mixed = mixed.slice(0, lim);
    }
    state.quiz.questions = mixed;
    state.quiz.index = 0;
    state.quiz.selected = null;
    state.quiz.revealed = false;
    state.quiz.correctCount = 0;
    state.quiz.answeredCount = 0;
    state.quiz.wrongItems = [];
  }

  function renderQuizBody() {
    if (state.quiz.questions.length === 0) buildQuiz();
    const list = state.quiz.questions;

    if (list.length === 0) {
      if (state.quiz.modeFilter === "review") {
        return `
          <div class="card" style="max-width:700px; text-align:center; padding:30px 20px;">
            <h3 style="margin-top:0;">🎉 Bạn đã trả lời đúng toàn bộ câu trong mục này!</h3>
            <p class="page-sub">Chuyển sang "Tất cả câu" để ôn luyện lại toàn bộ ngân hàng câu hỏi.</p>
            <button class="btn btn-primary" id="qz-all-mode-btn">Xem tất cả câu</button>
          </div>
        `;
      }
      return `<div class="card">Chưa có câu test cho bộ lọc này.</div>`;
    }
    if (state.quiz.index >= list.length) {
      const pct = state.quiz.answeredCount ? Math.round((state.quiz.correctCount / state.quiz.answeredCount) * 100) : 0;
      const wrongList = state.quiz.wrongItems || [];
      const letters = ["A", "B", "C", "D"];
      const reviewHtml = wrongList.length
        ? `
          <div class="quiz-review-list">
            <h3 style="margin:6px 0 2px; font-size:1rem;">📌 Điểm lại ${wrongList.length} câu vừa làm chưa đúng</h3>
            ${wrongList
              .map(
                ({ item, selected }) => `
              <div class="quiz-review-item">
                <div style="font-weight:750; margin-bottom:5px;">[Ngày ${item.day}] ${escapeHtml(item.q)}</div>
                <div style="color:var(--danger);">✗ Bạn chọn (${letters[selected]}): ${escapeHtml(item.opts[selected] || "")}</div>
                <div style="color:var(--success); margin-top:2px;">✓ Đáp án đúng (${letters[item.ans]}): ${escapeHtml(item.opts[item.ans] || "")}</div>
                <div style="color:var(--text-soft); margin-top:4px;">💡 ${escapeHtml(item.exp)}</div>
              </div>
            `
              )
              .join("")}
          </div>
        `
        : "";
      return `
        <div class="card" style="max-width:760px; text-align:center; padding:30px 22px;">
          <h2 style="margin-top:0;">🎉 Hoàn thành bài test!</h2>
          <p style="font-size:1.12rem; margin-bottom:16px;">Đúng <strong>${state.quiz.correctCount} / ${state.quiz.answeredCount}</strong> câu (${pct}%) · <strong>+${state.quiz.correctCount * 5} XP</strong></p>
          <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:10px;">
            <button class="btn btn-primary" id="qz-restart-btn">Làm lượt mới</button>
            ${wrongList.length ? `<button class="btn btn-warning" id="qz-retry-wrong-btn">🔁 Làm lại ${wrongList.length} câu vừa sai</button>` : ""}
          </div>
          ${reviewHtml}
        </div>
      `;
    }

    const item = list[state.quiz.index];
    const letters = ["A", "B", "C", "D"];
    return `
      <div class="card" style="max-width:760px;">
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:12px;">
          <span class="badge badge-primary">Câu ${state.quiz.index + 1}/${list.length} · Ngày ${item.day}</span>
          <span class="badge badge-success">Đúng: ${state.quiz.correctCount}/${state.quiz.answeredCount}</span>
        </div>
        <h3 style="margin:0 0 15px; font-size:1.1rem;">${escapeHtml(item.q)}</h3>
        <div>
          ${item.opts
            .map((opt, idx) => {
              let cls = "opt-btn";
              if (state.quiz.revealed) {
                if (idx === item.ans) cls += " correct";
                else if (idx === state.quiz.selected) cls += " wrong";
              }
              return `<button class="${cls}" data-qz-opt="${idx}" ${state.quiz.revealed ? "disabled" : ""}><span class="opt-letter">${letters[idx]}</span><span>${escapeHtml(opt)}</span></button>`;
            })
            .join("")}
        </div>
        ${
          state.quiz.revealed
            ? `
              <div class="memory-box anim-soft-reveal" style="margin-top:14px;">
                <div class="memory-box-title"><span>${state.quiz.selected === item.ans ? "✅ Chính xác! (+5 XP)" : "❌ Chưa đúng."}</span></div>
                <div>${escapeHtml(item.exp)}</div>
              </div>
              <div style="text-align:right; margin-top:10px;">
                <button class="btn btn-primary" id="qz-next-btn">${state.quiz.index + 1 === list.length ? "Xem kết quả →" : "Câu tiếp →"}</button>
              </div>
            `
            : ""
        }
      </div>
    `;
  }

  function renderQuiz() {
    if (state.quiz.questions.length === 0) buildQuiz();
    const dayOpts = DATA.days
      .map((d) => {
        const cnt = DATA.quickQuiz.filter((x) => x.day === d.day).length;
        return `<option value="${d.day}" ${state.quiz.dayFilter === String(d.day) ? "selected" : ""}>Ngày ${d.day} (${cnt} câu)</option>`;
      })
      .join("");

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Test nhanh Active Recall (${DATA.quickQuiz.length} câu)</h1>
          <p class="page-sub">Câu hỏi tư duy tình huống &amp; phân biệt bẫy khái niệm sát tài liệu.</p>
        </div>
      </div>
      <div class="toolbar">
        <select class="select" id="qz-day-filter">
          <option value="all" ${state.quiz.dayFilter === "all" ? "selected" : ""}>Tổng hợp cả 10 ngày (${DATA.quickQuiz.length} câu)</option>
          ${dayOpts}
        </select>
        <select class="select" id="qz-mode-filter">
          <option value="all" ${state.quiz.modeFilter === "all" ? "selected" : ""}>Tất cả câu</option>
          <option value="review" ${state.quiz.modeFilter === "review" ? "selected" : ""}>Chưa đúng / Chưa làm</option>
        </select>
        <select class="select" id="qz-limit-filter">
          <option value="10" ${state.quiz.limit === "10" ? "selected" : ""}>10 câu / lượt</option>
          <option value="20" ${state.quiz.limit === "20" ? "selected" : ""}>20 câu / lượt</option>
          <option value="all" ${state.quiz.limit === "all" ? "selected" : ""}>Tất cả câu trong mục</option>
        </select>
        <button class="btn btn-outline btn-sm" id="qz-shuffle-btn">🔀 Trộn lại</button>
      </div>
      <div class="sub-stage" id="qz-sub-stage">
        <div class="sub-pane is-incoming is-settled">${renderQuizBody()}</div>
      </div>
    `;
  }

  // ==================== VIEW 6: CUSTOMIZE STUDIO ====================
  function renderCustomizePanel() {
    const s = state.progress.settings;
    const tab = state.customize.tab;
    let panelHtml = "";

    if (tab === "theme") {
      panelHtml = `
        <div class="card">
          <h3 style="margin-top:0;">1. Chọn bảng màu nền Pixel</h3>
          <div class="preset-grid">
            <button class="preset-card ${s.preset === "sunset" ? "active" : ""}" data-set-preset="sunset">
              <div class="swatch-strip">
                <span style="background:#1d093d"></span>
                <span style="background:#b5217c"></span>
                <span style="background:#ff843b"></span>
                <span style="background:#75f04d"></span>
              </div>
              <strong>🌅 Hoàng hôn Pixel</strong>
              <div class="page-sub">Đúng màu ảnh mẫu, dịu mắt</div>
            </button>
            <button class="preset-card ${s.preset === "midnight" ? "active" : ""}" data-set-preset="midnight">
              <div class="swatch-strip">
                <span style="background:#070b1e"></span>
                <span style="background:#283570"></span>
                <span style="background:#38bdf8"></span>
                <span style="background:#34d399"></span>
              </div>
              <strong>🌌 Đêm Sao</strong>
              <div class="page-sub">Xanh đêm sâu, tập trung cao</div>
            </button>
            <button class="preset-card ${s.preset === "daybreak" ? "active" : ""}" data-set-preset="daybreak">
              <div class="swatch-strip">
                <span style="background:#fff9f4"></span>
                <span style="background:#f8a993"></span>
                <span style="background:#d9467b"></span>
                <span style="background:#85f255"></span>
              </div>
              <strong>☀️ Ban Mai Sáng</strong>
              <div class="page-sub">Nền kem sáng đọc ban ngày</div>
            </button>
          </div>

          <h3>2. Tinh chỉnh chi tiết giao diện &amp; 60fps</h3>
          <div class="ctrl-grid">
            <div class="ctrl-field">
              <div class="ctrl-label"><span>Màu nhấn nút &amp; viền</span><button class="btn btn-ghost btn-sm" id="cz-clear-color">Mặc định</button></div>
              <div class="color-row">
                <input type="color" class="color-input" id="cz-primary-color" value="${escapeHtml(s.customPrimary || (s.preset === "midnight" ? "#38bdf8" : s.preset === "daybreak" ? "#d9467b" : "#ff8642"))}" />
                <span style="font-size:0.84rem; color:var(--text-soft);">Tự chọn màu yêu thích</span>
              </div>
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Cỡ chữ đọc đáp án</span><strong id="val-fontsize">${s.fontSize}px</strong></div>
              <input type="range" min="14" max="20" step="0.5" value="${s.fontSize}" id="cz-fontsize" />
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Độ giãn dòng</span><strong id="val-lineheight">${s.lineHeight}</strong></div>
              <input type="range" min="1.45" max="2.05" step="0.05" value="${s.lineHeight}" id="cz-lineheight" />
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Độ đậm nền khung chữ</span><strong id="val-opacity">${Math.round(s.cardOpacity * 100)}%</strong></div>
              <input type="range" min="0.72" max="0.98" step="0.02" value="${s.cardOpacity}" id="cz-opacity" />
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Kiểu góc khung (Pixel ↔ Bo nhẹ)</span><strong id="val-radius">${s.radius}px</strong></div>
              <input type="range" min="0" max="14" step="2" value="${s.radius}" id="cz-radius" />
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Kiểu chuyển cảnh Slide</span></div>
              <select class="select" id="cz-anim-style">
                <option value="push" ${s.animStyle === "push" ? "selected" : ""}>Trượt Slide ngang (Canva Push)</option>
                <option value="dissolve" ${s.animStyle === "dissolve" ? "selected" : ""}>Hòa tan &amp; Zoom nhẹ (Canva Dissolve)</option>
                <option value="vertical" ${s.animStyle === "vertical" ? "selected" : ""}>Lướt dọc êm ái</option>
              </select>
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Tốc độ chuyển cảnh</span></div>
              <select class="select" id="cz-anim-dur">
                <option value="550" ${s.animDur === 550 ? "selected" : ""}>Chậm êm ái (550ms)</option>
                <option value="420" ${s.animDur === 420 ? "selected" : ""}>Mượt chuẩn Canva (420ms)</option>
                <option value="280" ${s.animDur === 280 ? "selected" : ""}>Nhanh gọn (280ms)</option>
                <option value="0" ${s.animDur === 0 ? "selected" : ""}>Tắt hiệu ứng</option>
              </select>
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Hoạt ảnh mây &amp; sao 60fps</span></div>
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.9rem;">
                <input type="checkbox" id="cz-pixel-motion" ${s.pixelMotion ? "checked" : ""} /> Bật bầu trời pixel chuyển động
              </label>
              <input type="range" min="0.4" max="2.2" step="0.2" value="${s.skySpeed}" id="cz-sky-speed" ${!s.pixelMotion ? "disabled" : ""} />
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Hiệu ứng Game</span></div>
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.9rem;">
                <input type="checkbox" id="cz-sound-fx" ${s.soundFx ? "checked" : ""} /> Âm thanh 8-bit nhẹ
              </label>
              <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.9rem;">
                <input type="checkbox" id="cz-show-hud" ${s.showHud ? "checked" : ""} /> Hiện thanh Level &amp; XP
              </label>
            </div>
          </div>

          <div style="margin-top:16px; display:flex; justify-content:flex-end;">
            <button class="btn btn-outline btn-sm" id="cz-reset-theme">↺ Khôi phục giao diện mặc định</button>
          </div>
        </div>
      `;
    } else if (tab === "questions") {
      const qOpts = DATA.questions
        .map((q) => {
          const short = q.title.replace(/^Câu\s+\d+:\s*/, "");
          return `<option value="${q.num}" ${state.customize.selectedQNum === q.num ? "selected" : ""}>Câu ${q.num} (Ngày ${q.day})${q.isEdited || q.isCustom ? " [Đã sửa]" : ""}: ${escapeHtml(short.slice(0, 55))}</option>`;
        })
        .join("");

      const currQ = getQuestion(state.customize.selectedQNum) || DATA.questions[0];
      const hasRich = /<(table|img)\b/i.test(currQ.html || "");
      const editorBodyVal = hasRich ? currQ.html : htmlToSimpleText(currQ.html);

      panelHtml = `
        <div class="card">
          <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:16px;">
            <select class="select" id="cz-q-select" style="flex:1; min-width:250px;">${qOpts}</select>
            <button class="btn btn-primary btn-sm" id="cz-q-add">+ Thêm câu mới</button>
          </div>

          <div style="display:grid; gap:13px;">
            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Tiêu đề câu hỏi</label>
              <input type="text" class="input" id="cz-q-title" value="${escapeHtml(currQ.title)}" />
            </div>

            <div class="ctrl-grid">
              <div>
                <label style="display:block; font-weight:700; margin-bottom:5px;">Thuộc Ngày học</label>
                <select class="select" id="cz-q-day">
                  ${DATA.days.map((d) => `<option value="${d.day}" ${currQ.day === d.day ? "selected" : ""}>Ngày ${d.day}</option>`).join("")}
                </select>
              </div>
              <div>
                <label style="display:block; font-weight:700; margin-bottom:5px;">Loại câu</label>
                <select class="select" id="cz-q-type">
                  <option value="Lý thuyết & Phân tích" ${currQ.type === "Lý thuyết & Phân tích" ? "selected" : ""}>Lý thuyết &amp; Phân tích</option>
                  <option value="So sánh" ${currQ.type === "So sánh" ? "selected" : ""}>So sánh</option>
                </select>
              </div>
            </div>

            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Khung ý 30 giây (mỗi dòng 1 ý chính)</label>
              <textarea class="textarea" rows="4" id="cz-q-outline">${escapeHtml(currQ.outline.join("\n"))}</textarea>
            </div>

            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">Từ khóa ăn điểm (cách nhau bằng dấu phẩy)</label>
              <input type="text" class="input" id="cz-q-keywords" value="${escapeHtml(currQ.keywords.join(", "))}" />
            </div>

            <div>
              <label style="display:block; font-weight:700; margin-bottom:5px;">
                Nội dung đáp án chi tiết ${hasRich ? "(Câu này có Bảng so sánh / Sơ đồ HTML)" : "(Gõ tự nhiên, bắt đầu dòng bằng • để tạo gạch đầu dòng)"}
              </label>
              <div class="editor-toolbar">
                <button type="button" class="btn btn-outline btn-sm" data-fmt="heading">+ Thêm mục 1.</button>
                <button type="button" class="btn btn-outline btn-sm" data-fmt="bullet">+ Gạch đầu dòng •</button>
                <button type="button" class="btn btn-outline btn-sm" data-fmt="vd">+ Chèn VD:</button>
                <button type="button" class="btn btn-outline btn-sm" data-fmt="luuy">+ Chèn Lưu ý:</button>
              </div>
              <textarea class="textarea" rows="10" id="cz-q-body">${escapeHtml(editorBodyVal)}</textarea>
            </div>

            <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; align-items:center;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button class="btn btn-primary" id="cz-q-save">💾 Lưu câu hỏi này</button>
                <button class="btn btn-outline" id="cz-q-preview">👁️ Xem thử trong mục Học</button>
              </div>
              <button class="btn btn-outline btn-sm danger" id="cz-q-restore">
                ${currQ.isCustom ? "🗑️ Xóa câu tự thêm" : "↺ Khôi phục bản gốc"}
              </button>
            </div>
            ${state.customize.statusMsg ? `<div class="badge badge-success" style="padding:8px 12px;">${escapeHtml(state.customize.statusMsg)}</div>` : ""}
          </div>
        </div>
      `;
    } else {
      // Tab 3: Quiz Editor & Backup
      const qzOpts = DATA.quickQuiz
        .map((x, idx) => `<option value="${x.id}" ${state.customize.selectedQuizId === x.id ? "selected" : ""}>Câu #${idx + 1} (Ngày ${x.day}): ${escapeHtml(x.q.slice(0, 52))}...</option>`)
        .join("");
      const currQz = DATA.quickQuiz.find((x) => x.id === state.customize.selectedQuizId) || DATA.quickQuiz[0];

      panelHtml = `
        <div class="card" style="margin-bottom:16px;">
          <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin-bottom:14px;">
            <select class="select" id="cz-qz-select" style="flex:1; min-width:240px;">${qzOpts}</select>
            <button class="btn btn-primary btn-sm" id="cz-qz-add">+ Thêm câu Test mới</button>
          </div>

          ${
            currQz
              ? `
            <div style="display:grid; gap:12px;">
              <div>
                <label style="display:block; font-weight:700; margin-bottom:5px;">Ngày áp dụng</label>
                <select class="select" id="cz-qz-day">
                  ${DATA.days.map((d) => `<option value="${d.day}" ${currQz.day === d.day ? "selected" : ""}>Ngày ${d.day}</option>`).join("")}
                </select>
              </div>
              <div>
                <label style="display:block; font-weight:700; margin-bottom:5px;">Nội dung câu hỏi trắc nghiệm</label>
                <textarea class="textarea" rows="2" id="cz-qz-q">${escapeHtml(currQz.q)}</textarea>
              </div>
              <div class="ctrl-grid">
                ${["A", "B", "C", "D"]
                  .map(
                    (L, idx) => `
                  <div>
                    <label style="display:flex; justify-content:space-between; font-weight:700; margin-bottom:4px;">
                      <span>Đáp án ${L}</span>
                      <label style="font-weight:600; cursor:pointer;"><input type="radio" name="cz-qz-ans" value="${idx}" ${currQz.ans === idx ? "checked" : ""} /> Đáp án đúng</label>
                    </label>
                    <input type="text" class="input" id="cz-qz-opt-${idx}" value="${escapeHtml(currQz.opts[idx] || "")}" />
                  </div>
                `
                  )
                  .join("")}
              </div>
              <div>
                <label style="display:block; font-weight:700; margin-bottom:5px;">Giải thích đáp án</label>
                <textarea class="textarea" rows="2" id="cz-qz-exp">${escapeHtml(currQz.exp)}</textarea>
              </div>
              <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                <button class="btn btn-primary" id="cz-qz-save">💾 Lưu câu Test này</button>
                ${state.customize.statusMsg ? `<span class="badge badge-success">${escapeHtml(state.customize.statusMsg)}</span>` : ""}
              </div>
            </div>
          `
              : ""
          }
        </div>

        <div class="card">
          <h3 style="margin-top:0;">📦 Sao lưu &amp; Đồng bộ dữ liệu (Máy tính ↔ iPhone)</h3>
          <p class="page-sub" style="margin-bottom:14px;">Xuất toàn bộ tiến độ + câu hỏi/giao diện đã chỉnh sửa ra file <code>.json</code> để chuyển sang thiết bị khác hoặc lưu dự phòng.</p>
          <div style="display:flex; flex-wrap:wrap; gap:10px;">
            <button class="btn btn-primary btn-sm" id="cz-export-btn">⬇️ Tải file sao lưu (.json)</button>
            <label class="btn btn-outline btn-sm" style="cursor:pointer;">
              ⬆️ Nhập file sao lưu (.json)
              <input type="file" accept=".json,application/json" id="cz-import-input" hidden />
            </label>
          </div>
        </div>
      `;
    }

      return panelHtml;
  }

  function renderCustomize() {
    const tab = state.customize.tab;
    const subtabsHtml = `
      <div class="subtabs" id="cz-subtabs">
        <div class="liquid-pill sub-liquid-pill" id="cz-liquid-pill" aria-hidden="true"></div>
        <button class="subtab-btn ${tab === "theme" ? "active" : ""}" data-cz-tab="theme">🎨 Giao diện &amp; Hoạt ảnh</button>
        <button class="subtab-btn ${tab === "questions" ? "active" : ""}" data-cz-tab="questions">✏️ Sửa Câu hỏi &amp; Đáp án</button>
        <button class="subtab-btn ${tab === "quiz" ? "active" : ""}" data-cz-tab="quiz">⚡ Sửa Test nhanh &amp; Sao lưu</button>
      </div>
    `;

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Trung tâm Tinh chỉnh chi tiết</h1>
          <p class="page-sub">Tự do chỉnh sửa câu hỏi, đáp án, bộ trắc nghiệm và phối màu giao diện pixel theo ý thích.</p>
        </div>
      </div>
      ${subtabsHtml}
      <div class="sub-stage" id="cz-sub-stage">
        <div class="sub-pane is-incoming is-settled">${renderCustomizePanel()}</div>
      </div>
    `;
  }

  // ==================== RENDER & EVENTS ====================
  function getActiveViewMarkup() {
    if (state.view === "roadmap") return renderRoadmap();
    if (state.view === "study") return renderStudy();
    if (state.view === "flashcards") return renderFlashcards();
    if (state.view === "oral") return renderOral();
    if (state.view === "quiz") return renderQuiz();
    if (state.view === "customize") return renderCustomize();
    return "";
  }

  function stripIds(root) {
    if (!root) return;
    if (root.hasAttribute("id")) root.removeAttribute("id");
    root.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  }

  function render(direction) {
    const main = document.getElementById("main");
    if (!main) return;

    const html = getActiveViewMarkup();
    let stage = main.querySelector(":scope > .view-stage");
    if (!stage) {
      main.innerHTML = `<div class="view-stage"><div class="view-pane is-incoming is-settled">${html}</div></div><footer class="mobile-copyright">© Bản quyền thuộc về <strong>Lê Xuân Kiên</strong></footer>`;
      bindViewEvents();
      return;
    }

    runCanvaSlide(stage, "view-pane", html, direction, bindViewEvents);
  }

  function handleMasteryChange(num, val, autoAdvanceList) {
    const prev = getMastery(num);
    state.progress.mastery[num] = val;

    if (val === "mastered" && prev !== "mastered") {
      sfxWin();
      const st = computeStats();
      showXpToast(`+10 XP! (${st.mastered}/${st.total} · LV.${st.level})`);
    } else {
      sfxClick();
    }

    let moved = false;
    if (val === "mastered" && Array.isArray(autoAdvanceList)) {
      const idx = autoAdvanceList.findIndex((q) => q.num === num);
      if (idx >= 0 && idx + 1 < autoAdvanceList.length) {
        state.study.activeNum = autoAdvanceList[idx + 1].num;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        moved = true;
      }
    }

    saveProgress();
    return moved;
  }

  function bindStudyBodyEvents() {
    document.querySelectorAll("[data-select-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        const prevNum = state.study.activeNum;
        const nextNum = Number(btn.dataset.selectQ);
        const dir = nextNum > prevNum ? "forward" : nextNum < prevNum ? "backward" : false;
        state.study.activeNum = nextNum;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly(dir, true);
      });
    });

    document.getElementById("study-reset-filters")?.addEventListener("click", () => {
      state.study.dayFilter = "all";
      state.study.statusFilter = "all";
      state.study.search = "";
      render(false);
    });

    document.getElementById("study-edit-this")?.addEventListener("click", (e) => {
      sfxClick();
      setView("customize", { customizeQNum: Number(e.currentTarget.dataset.editQ) });
    });

    document.getElementById("study-star-btn")?.addEventListener("click", () => {
      sfxClick();
      const n = state.study.activeNum;
      if (state.progress.starred.includes(n)) state.progress.starred = state.progress.starred.filter((x) => x !== n);
      else state.progress.starred.push(n);
      saveProgress();
      updateStudyReaderOnly(false, false);
    });

    document.getElementById("study-recall-toggle")?.addEventListener("click", () => {
      sfxFlip();
      state.study.recallMode = !state.study.recallMode;
      state.study.answerRevealed = !state.study.recallMode;
      updateStudyReaderOnly(false, false);
    });

    document.getElementById("study-reveal-btn")?.addEventListener("click", () => {
      sfxFlip();
      state.study.answerRevealed = true;
      updateStudyReaderOnly(false, false);
    });

    document.querySelectorAll("[data-set-mastery]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = getFilteredStudyQuestions();
        const moved = handleMasteryChange(state.study.activeNum, btn.dataset.setMastery, list);
        updateStudyReaderOnly(moved ? "forward" : false, moved);
      });
    });

    document.getElementById("study-prev-btn")?.addEventListener("click", () => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx > 0) {
        sfxClick();
        state.study.activeNum = list[idx - 1].num;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly("backward", true);
      }
    });

    document.getElementById("study-next-btn")?.addEventListener("click", () => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx >= 0 && idx + 1 < list.length) {
        sfxClick();
        state.study.activeNum = list[idx + 1].num;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly("forward", true);
      }
    });

    document.querySelectorAll(".doc-diagram").forEach((img) => {
      img.addEventListener("click", () => {
        const modal = document.getElementById("img-modal");
        const modalImg = document.getElementById("img-modal-src");
        if (modal && modalImg) {
          modalImg.src = img.src;
          modal.hidden = false;
        }
      });
    });
  }

  function bindReaderPaneEvents() {
    document.getElementById("study-edit-this")?.addEventListener("click", (e) => {
      sfxClick();
      setView("customize", { customizeQNum: Number(e.currentTarget.dataset.editQ) });
    });
    document.getElementById("study-star-btn")?.addEventListener("click", () => {
      sfxClick();
      const n = state.study.activeNum;
      if (state.progress.starred.includes(n)) state.progress.starred = state.progress.starred.filter((x) => x !== n);
      else state.progress.starred.push(n);
      saveProgress();
      updateStudyReaderOnly(false, false);
    });
    document.getElementById("study-recall-toggle")?.addEventListener("click", () => {
      sfxFlip();
      state.study.recallMode = !state.study.recallMode;
      state.study.answerRevealed = !state.study.recallMode;
      updateStudyReaderOnly(false, false);
    });
    document.getElementById("study-reveal-btn")?.addEventListener("click", () => {
      sfxFlip();
      state.study.answerRevealed = true;
      updateStudyReaderOnly(false, false);
    });
    document.querySelectorAll("[data-set-mastery]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const list = getFilteredStudyQuestions();
        const moved = handleMasteryChange(state.study.activeNum, btn.dataset.setMastery, list);
        updateStudyReaderOnly(moved ? "forward" : false, moved);
      });
    });
    document.getElementById("study-prev-btn")?.addEventListener("click", () => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx > 0) {
        sfxClick();
        state.study.activeNum = list[idx - 1].num;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly("backward", true);
      }
    });
    document.getElementById("study-next-btn")?.addEventListener("click", () => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx >= 0 && idx + 1 < list.length) {
        sfxClick();
        state.study.activeNum = list[idx + 1].num;
        state.progress.lastQuestionNum = state.study.activeNum;
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly("forward", true);
      }
    });
    document.querySelectorAll(".doc-diagram").forEach((img) => {
      img.addEventListener("click", () => {
        const modal = document.getElementById("img-modal");
        const modalImg = document.getElementById("img-modal-src");
        if (modal && modalImg) { modalImg.src = img.src; modal.hidden = false; }
      });
    });
  }

  function updateStudyReaderOnly(direction, scrollTop) {
    const readerStage = document.getElementById("reader-stage");
    if (!readerStage) {
      updateStudyBodyOnly(scrollTop);
      return;
    }

    const list = getFilteredStudyQuestions();
    const current = list.find((q) => q.num === state.study.activeNum) || list[0];
    if (!current) {
      updateStudyBodyOnly(scrollTop);
      return;
    }

    // Update left question sidebar dots & active highlight cleanly without rebuilding it
    document.querySelectorAll("[data-select-q]").forEach((btn) => {
      const n = Number(btn.dataset.selectQ);
      btn.classList.toggle("active", n === current.num);
      const dot = btn.querySelector(".status-dot");
      if (dot) {
        dot.className = `status-dot ${getMastery(n)}`;
      }
    });

    const currIdx = list.findIndex((q) => q.num === current.num);
    const currMastery = getMastery(current.num);
    const isStarred = state.progress.starred.includes(current.num);
    const dayObj = getDayInfo(current.day);
    const showAnswer = !state.study.recallMode || state.study.answerRevealed;
    const enhancedHtml = showAnswer ? enhanceAnswerHtml(current.html) : "";
    const cardHtml = renderStudyReaderCard(current, currIdx, list.length, currMastery, isStarred, dayObj, showAnswer, enhancedHtml);
    runCanvaSlide(readerStage, "reader-pane", cardHtml, direction, bindReaderPaneEvents);

    if (scrollTop) {
      readerStage.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function updateStudyBodyOnly(scrollTop) {
    const sidebarScroll = document.querySelector(".q-sidebar")?.scrollTop || 0;
    const el = document.getElementById("study-body");
    if (!el) return;
    el.innerHTML = renderStudyBody();
    const newSidebar = document.querySelector(".q-sidebar");
    if (newSidebar) newSidebar.scrollTop = sidebarScroll;
    bindStudyBodyEvents();
    if (scrollTop) {
      document.getElementById("reader-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function bindViewEvents() {
    // Roadmap
    document.getElementById("hero-continue-btn")?.addEventListener("click", () => {
      sfxClick();
      const q = getQuestion(state.progress.lastQuestionNum) || DATA.questions[0];
      setView("study", { dayFilter: q.day, activeNum: q.num });
    });
    document.getElementById("hero-oral-btn")?.addEventListener("click", () => { sfxClick(); setView("oral"); });
    document.getElementById("hero-custom-btn")?.addEventListener("click", () => { sfxClick(); setView("customize"); });

    document.querySelectorAll("[data-open-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView("study", { dayFilter: btn.dataset.openDay, activeNum: btn.dataset.firstQ });
      });
    });
    document.querySelectorAll("[data-fc-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        state.flashcards.dayFilter = btn.dataset.fcDay;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        setView("flashcards");
      });
    });
    document.querySelectorAll("[data-quiz-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView("quiz", { quizDay: btn.dataset.quizDay });
      });
    });

    // Study
    if (state.view === "study") {
      bindStudyBodyEvents();
      document.getElementById("study-day-filter")?.addEventListener("change", (e) => {
        state.study.dayFilter = e.target.value;
        const first = getFilteredStudyQuestions()[0];
        if (first) state.study.activeNum = first.num;
        updateStudyBodyOnly(false);
      });
      document.getElementById("study-status-filter")?.addEventListener("change", (e) => {
        state.study.statusFilter = e.target.value;
        updateStudyBodyOnly(false);
      });
      document.getElementById("study-search-input")?.addEventListener("input", (e) => {
        state.study.search = e.target.value;
        updateStudyBodyOnly(false);
      });
    }

    // Flashcards
    if (state.view === "flashcards") {
      const bindFcSubEvents = () => {
        document.getElementById("fc-reset-btn")?.addEventListener("click", () => {
          state.flashcards.dayFilter = "all";
          state.flashcards.modeFilter = "all";
          state.flashcards.index = 0;
          slideFcSub("forward");
        });

        const fcCardEl = document.getElementById("fc-card-el");
        if (fcCardEl) {
          let touchStartX = 0;
          let touchStartY = 0;
          let swiped = false;
          fcCardEl.addEventListener("touchstart", (e) => {
            touchStartX = e.changedTouches[0].clientX;
            touchStartY = e.changedTouches[0].clientY;
            swiped = false;
          }, { passive: true });
          fcCardEl.addEventListener("touchend", (e) => {
            const dx = e.changedTouches[0].clientX - touchStartX;
            const dy = e.changedTouches[0].clientY - touchStartY;
            if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              swiped = true;
              if (dx < 0) document.getElementById("fc-next-btn")?.click();
              else document.getElementById("fc-prev-btn")?.click();
            }
          }, { passive: true });
          fcCardEl.addEventListener("click", (e) => {
            if (swiped || e.target.closest("#fc-open-full")) return;
            sfxFlip();
            state.flashcards.flipped = !state.flashcards.flipped;
            fcCardEl.classList.toggle("flipped", state.flashcards.flipped);
          });
        }

        document.getElementById("fc-open-full")?.addEventListener("click", (e) => {
          e.stopPropagation();
          const num = Number(e.currentTarget.dataset.fcQ);
          const q = getQuestion(num);
          setView("study", { dayFilter: q?.day || "all", activeNum: num });
        });
        document.getElementById("fc-prev-btn")?.addEventListener("click", () => {
          if (state.flashcards.index > 0) {
            sfxClick();
            state.flashcards.index -= 1;
            state.flashcards.flipped = false;
            slideFcSub("backward");
          }
        });
        document.getElementById("fc-next-btn")?.addEventListener("click", () => {
          const cards = getFilteredFlashcards();
          if (state.flashcards.index < cards.length - 1) {
            sfxClick();
            state.flashcards.index += 1;
            state.flashcards.flipped = false;
            slideFcSub("forward");
          }
        });
        document.getElementById("fc-master-btn")?.addEventListener("click", () => {
          const cards = getFilteredFlashcards();
          const curr = cards[state.flashcards.index];
          if (!curr) return;
          handleMasteryChange(curr.num, "mastered", null);
          if (state.flashcards.index < cards.length - 1) state.flashcards.index += 1;
          state.flashcards.flipped = false;
          slideFcSub("forward");
        });
        document.getElementById("fc-vague-btn")?.addEventListener("click", () => {
          const cards = getFilteredFlashcards();
          const curr = cards[state.flashcards.index];
          if (!curr) return;
          handleMasteryChange(curr.num, "vague", null);
          if (state.flashcards.index < cards.length - 1) state.flashcards.index += 1;
          state.flashcards.flipped = false;
          slideFcSub("forward");
        });
      };

      const slideFcSub = (dir) => {
        const st = document.getElementById("fc-sub-stage");
        if (!st) { render(false); return; }
        runCanvaSlide(st, "sub-pane", renderFlashcardBody(), dir, bindFcSubEvents);
      };

      bindFcSubEvents();
      document.getElementById("fc-day-filter")?.addEventListener("change", (e) => {
        state.flashcards.dayFilter = e.target.value;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        slideFcSub("forward");
      });
      document.getElementById("fc-mode-filter")?.addEventListener("change", (e) => {
        state.flashcards.modeFilter = e.target.value;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        slideFcSub("forward");
      });
      document.getElementById("fc-shuffle-btn")?.addEventListener("click", () => {
        sfxClick();
        state.flashcards.order = shuffle(DATA.questions.map((q) => q.num));
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        slideFcSub("forward");
      });
    }

    // Oral Exam
    if (state.view === "oral") {
      document.getElementById("oral-scope")?.addEventListener("change", (e) => {
        state.oral.scope = e.target.value;
        render(false);
      });
      document.getElementById("oral-day-scope")?.addEventListener("change", (e) => { state.oral.dayScope = e.target.value; });
      document.getElementById("oral-count")?.addEventListener("change", (e) => { state.oral.count = Number(e.target.value); });
      document.getElementById("oral-minutes")?.addEventListener("change", (e) => { state.oral.minutes = Number(e.target.value); });
      document.getElementById("oral-draw-btn")?.addEventListener("click", startOralDraw);

      document.querySelectorAll("[data-oral-hint]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxClick();
          const n = btn.dataset.oralHint;
          state.oral.hintVisible[n] = !state.oral.hintVisible[n];
          render(false);
        });
      });
      document.querySelectorAll("[data-oral-ans]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxFlip();
          const n = btn.dataset.oralAns;
          state.oral.answerVisible[n] = !state.oral.answerVisible[n];
          render(false);
        });
      });
      document.querySelectorAll("[data-oral-draft]").forEach((ta) => {
        ta.addEventListener("input", (e) => { state.oral.drafts[ta.dataset.oralDraft] = e.target.value; });
      });
      document.querySelectorAll("[data-oral-rate]").forEach((btn) => {
        btn.addEventListener("click", () => {
          handleMasteryChange(Number(btn.dataset.qnum), btn.dataset.oralRate, null);
          render(false);
        });
      });
      document.querySelectorAll(".doc-diagram").forEach((img) => {
        img.addEventListener("click", () => {
          const modal = document.getElementById("img-modal");
          const modalImg = document.getElementById("img-modal-src");
          if (modal && modalImg) { modalImg.src = img.src; modal.hidden = false; }
        });
      });
      document.getElementById("oral-finish-btn")?.addEventListener("click", () => {
        sfxClick();
        stopOralTimer();
        const masteredCount = state.oral.drawnNums.filter((n) => getMastery(n) === "mastered").length;
        const notes = {};
        state.oral.drawnNums.forEach((n) => {
          const val = (state.oral.drafts[n] || "").trim();
          if (val) notes[n] = val.slice(0, 400);
        });
        state.progress.oralHistory.unshift({
          date: new Date().toLocaleString("vi-VN"),
          nums: state.oral.drawnNums.slice(),
          masteredCount,
          total: state.oral.drawnNums.length,
          notes
        });
        state.progress.oralHistory = state.progress.oralHistory.slice(0, 10);
        saveProgress();
        state.oral.status = "setup";
        render("backward");
      });
    }

    // Quiz
    if (state.view === "quiz") {
      const bindQzSubEvents = () => {
        document.querySelectorAll("[data-qz-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            if (state.quiz.revealed) return;
            const idx = Number(btn.dataset.qzOpt);
            const item = state.quiz.questions[state.quiz.index];
            const ok = idx === item.ans;
            if (ok) { sfxWin(); showXpToast("+5 XP!"); }
            else sfxWrong();

            state.quiz.selected = idx;
            state.quiz.revealed = true;
            state.quiz.answeredCount += 1;
            if (ok) state.quiz.correctCount += 1;
            else state.quiz.wrongItems.push({ item, selected: idx });
            state.progress.quizAnswers[item.id] = { selected: idx, correct: ok };
            saveProgress();
            slideQzSub(false);
          });
        });
        document.getElementById("qz-next-btn")?.addEventListener("click", () => {
          sfxClick();
          state.quiz.index += 1;
          state.quiz.selected = null;
          state.quiz.revealed = false;
          slideQzSub("forward");
        });
        document.getElementById("qz-restart-btn")?.addEventListener("click", () => {
          sfxClick();
          buildQuiz();
          slideQzSub("backward");
        });
        document.getElementById("qz-retry-wrong-btn")?.addEventListener("click", () => {
          sfxClick();
          const retryPool = (state.quiz.wrongItems || []).map((w) => w.item);
          if (retryPool.length > 0) {
            buildQuiz(retryPool);
            slideQzSub("backward");
          }
        });
        document.getElementById("qz-all-mode-btn")?.addEventListener("click", () => {
          sfxClick();
          state.quiz.modeFilter = "all";
          const modeSel = document.getElementById("qz-mode-filter");
          if (modeSel) modeSel.value = "all";
          buildQuiz();
          slideQzSub("forward");
        });
      };

      const slideQzSub = (dir) => {
        const st = document.getElementById("qz-sub-stage");
        if (!st) { render(false); return; }
        runCanvaSlide(st, "sub-pane", renderQuizBody(), dir, bindQzSubEvents);
      };

      bindQzSubEvents();
      document.getElementById("qz-day-filter")?.addEventListener("change", (e) => {
        state.quiz.dayFilter = e.target.value;
        buildQuiz();
        slideQzSub("forward");
      });
      document.getElementById("qz-mode-filter")?.addEventListener("change", (e) => {
        state.quiz.modeFilter = e.target.value;
        buildQuiz();
        slideQzSub("forward");
      });
      document.getElementById("qz-limit-filter")?.addEventListener("change", (e) => {
        state.quiz.limit = e.target.value;
        buildQuiz();
        slideQzSub("forward");
      });
      document.getElementById("qz-shuffle-btn")?.addEventListener("click", () => {
        sfxClick();
        buildQuiz();
        slideQzSub("forward");
      });
    }

    // Customize Studio
    if (state.view === "customize") {
      const CZ_TAB_ORDER = ["theme", "questions", "quiz"];
      const slideCzSub = (dir) => {
        const st = document.getElementById("cz-sub-stage");
        if (!st) { render(false); return; }
        runCanvaSlide(st, "sub-pane", renderCustomizePanel(), dir, bindCzPanelEvents);
      };

      const bindCzPanelEvents = () => {
        // Tab 1: Theme & FX
        document.querySelectorAll("[data-set-preset]").forEach((btn) => {
          btn.addEventListener("click", () => {
            sfxClick();
            state.progress.settings.preset = btn.dataset.setPreset;
            state.progress.settings.customPrimary = "";
            applyVisualSettings();
            saveProgress();
            slideCzSub(false);
          });
        });

        document.getElementById("cz-primary-color")?.addEventListener("input", (e) => {
          state.progress.settings.customPrimary = e.target.value;
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-clear-color")?.addEventListener("click", () => {
          state.progress.settings.customPrimary = "";
          applyVisualSettings();
          saveProgress();
          slideCzSub(false);
        });
        document.getElementById("cz-fontsize")?.addEventListener("input", (e) => {
          state.progress.settings.fontSize = Number(e.target.value);
          document.getElementById("val-fontsize").textContent = `${e.target.value}px`;
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-lineheight")?.addEventListener("input", (e) => {
          state.progress.settings.lineHeight = Number(e.target.value);
          document.getElementById("val-lineheight").textContent = e.target.value;
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-opacity")?.addEventListener("input", (e) => {
          state.progress.settings.cardOpacity = Number(e.target.value);
          document.getElementById("val-opacity").textContent = `${Math.round(Number(e.target.value) * 100)}%`;
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-radius")?.addEventListener("input", (e) => {
          state.progress.settings.radius = Number(e.target.value);
          document.getElementById("val-radius").textContent = `${e.target.value}px`;
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-anim-style")?.addEventListener("change", (e) => {
          state.progress.settings.animStyle = e.target.value;
          saveProgress();
        });
        document.getElementById("cz-anim-dur")?.addEventListener("change", (e) => {
          state.progress.settings.animDur = Number(e.target.value);
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-pixel-motion")?.addEventListener("change", (e) => {
          state.progress.settings.pixelMotion = e.target.checked;
          applyVisualSettings();
          saveProgress();
          slideCzSub(false);
        });
        document.getElementById("cz-sky-speed")?.addEventListener("input", (e) => {
          state.progress.settings.skySpeed = Number(e.target.value);
          applyVisualSettings();
          saveProgress();
        });
        document.getElementById("cz-sound-fx")?.addEventListener("change", (e) => {
          state.progress.settings.soundFx = e.target.checked;
          if (e.target.checked) sfxWin();
          saveProgress();
        });
        document.getElementById("cz-show-hud")?.addEventListener("change", (e) => {
          state.progress.settings.showHud = e.target.checked;
          saveProgress();
        });
        document.getElementById("cz-reset-theme")?.addEventListener("click", () => {
          sfxClick();
          state.progress.settings = defaultSettings();
          applyVisualSettings();
          saveProgress();
          slideCzSub(false);
        });

        // Tab 2: Question & Answer Editor
        document.getElementById("cz-q-select")?.addEventListener("change", (e) => {
          state.customize.selectedQNum = Number(e.target.value);
          state.customize.statusMsg = "";
          slideCzSub(false);
        });

        document.getElementById("cz-q-add")?.addEventListener("click", () => {
          sfxClick();
          const maxNum = DATA.questions.reduce((mx, q) => Math.max(mx, q.num), 91);
          const newNum = maxNum + 1;
          state.progress.extraQuestions.push({
            num: newNum,
            day: 1,
            type: "Lý thuyết & Phân tích",
            title: `Câu ${newNum}: Câu hỏi ôn tập tự thêm`,
            outline: ["1. Khái niệm / Định nghĩa", "2. Nội dung chính & Cơ sở pháp lý", "3. Ví dụ minh họa"],
            keywords: ["Luật quốc tế"],
            html: "<p><strong>1. Định nghĩa:</strong> Nhập nội dung tại đây...</p>"
          });
          rebuildMergedData();
          state.flashcards.order = DATA.questions.map((q) => q.num);
          state.customize.selectedQNum = newNum;
          state.customize.statusMsg = `Đã thêm Câu ${newNum}! Hãy sửa nội dung và bấm Lưu.`;
          saveProgress();
          slideCzSub(false);
        });

        document.querySelectorAll("[data-fmt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const ta = document.getElementById("cz-q-body");
            if (!ta) return;
            const snippets = {
              heading: "\n1. Mục mới:\n",
              bullet: "\n• Ý chính mới",
              vd: "\nVD: Ví dụ minh họa thực tiễn...",
              luuy: "\nLưu ý: Điểm cần nhớ khi thi..."
            };
            const ins = snippets[btn.dataset.fmt] || "";
            const pos = ta.selectionStart || ta.value.length;
            ta.value = ta.value.slice(0, pos) + ins + ta.value.slice(pos);
            ta.focus();
          });
        });

        document.getElementById("cz-q-save")?.addEventListener("click", () => {
          const num = state.customize.selectedQNum;
          const currQ = getQuestion(num);
          if (!currQ) return;

          const title = document.getElementById("cz-q-title")?.value.trim() || currQ.title;
          const day = Number(document.getElementById("cz-q-day")?.value) || currQ.day;
          const type = document.getElementById("cz-q-type")?.value || currQ.type;
          const outlineRaw = document.getElementById("cz-q-outline")?.value || "";
          const kwRaw = document.getElementById("cz-q-keywords")?.value || "";
          const bodyRaw = document.getElementById("cz-q-body")?.value || "";

          const outline = outlineRaw.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
          const keywords = kwRaw.split(",").map((x) => x.trim()).filter(Boolean);
          const html = simpleTextToHtml(bodyRaw);

          if (currQ.isCustom) {
            const idx = state.progress.extraQuestions.findIndex((x) => Number(x.num) === num);
            if (idx >= 0) {
              state.progress.extraQuestions[idx] = { num, day, type, title, outline, keywords, html };
            }
          } else {
            state.progress.customQuestions[num] = { day, type, title, outline, keywords, html };
          }

          rebuildMergedData();
          state.customize.statusMsg = `✓ Đã lưu thay đổi cho Câu ${num}!`;
          sfxWin();
          saveProgress();
          slideCzSub(false);
        });

        document.getElementById("cz-q-preview")?.addEventListener("click", () => {
          const currQ = getQuestion(state.customize.selectedQNum);
          if (currQ) setView("study", { dayFilter: currQ.day, activeNum: currQ.num });
        });

        document.getElementById("cz-q-restore")?.addEventListener("click", () => {
          const num = state.customize.selectedQNum;
          const currQ = getQuestion(num);
          if (!currQ) return;
          if (currQ.isCustom) {
            if (!window.confirm(`Xóa Câu ${num} bạn đã thêm?`)) return;
            state.progress.extraQuestions = state.progress.extraQuestions.filter((x) => Number(x.num) !== num);
            state.customize.selectedQNum = 1;
          } else {
            if (!window.confirm(`Khôi phục Câu ${num} về đúng nguyên bản ban đầu?`)) return;
            delete state.progress.customQuestions[num];
          }
          rebuildMergedData();
          state.flashcards.order = DATA.questions.map((q) => q.num);
          state.customize.statusMsg = "Đã khôi phục về nguyên bản!";
          sfxClick();
          saveProgress();
          slideCzSub(false);
        });

        // Tab 3: Quiz Editor & Backup
        document.getElementById("cz-qz-select")?.addEventListener("change", (e) => {
          state.customize.selectedQuizId = e.target.value;
          state.customize.statusMsg = "";
          slideCzSub(false);
        });

        document.getElementById("cz-qz-add")?.addEventListener("click", () => {
          sfxClick();
          const extra = Array.isArray(state.progress.customQuiz.__extra) ? state.progress.customQuiz.__extra : [];
          const newId = `qz_custom_${Date.now()}`;
          extra.push({
            id: newId,
            day: 1,
            q: "Câu hỏi trắc nghiệm mới?",
            opts: ["Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D"],
            ans: 0,
            exp: "Giải thích ngắn gọn..."
          });
          state.progress.customQuiz.__extra = extra;
          rebuildMergedData();
          buildQuiz();
          state.customize.selectedQuizId = newId;
          state.customize.statusMsg = "Đã thêm câu test mới!";
          saveProgress();
          slideCzSub(false);
        });

        document.getElementById("cz-qz-save")?.addEventListener("click", () => {
          const id = state.customize.selectedQuizId;
          const day = Number(document.getElementById("cz-qz-day")?.value) || 1;
          const q = document.getElementById("cz-qz-q")?.value.trim() || "";
          const opts = [0, 1, 2, 3].map((i) => document.getElementById(`cz-qz-opt-${i}`)?.value.trim() || `Đáp án ${i + 1}`);
          const ansChecked = document.querySelector('input[name="cz-qz-ans"]:checked');
          const ans = ansChecked ? Number(ansChecked.value) : 0;
          const exp = document.getElementById("cz-qz-exp")?.value.trim() || "";

          if (id.startsWith("qz_custom_")) {
            const extra = state.progress.customQuiz.__extra || [];
            const idx = extra.findIndex((x) => x.id === id);
            if (idx >= 0) extra[idx] = { id, day, q, opts, ans, exp };
          } else {
            state.progress.customQuiz[id] = { day, q, opts, ans, exp };
          }

          rebuildMergedData();
          buildQuiz();
          state.customize.statusMsg = "✓ Đã lưu câu trắc nghiệm!";
          sfxWin();
          saveProgress();
          slideCzSub(false);
        });

        document.getElementById("cz-export-btn")?.addEventListener("click", () => {
          sfxClick();
          const blob = new Blob([JSON.stringify(state.progress, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `cpqt-quest-backup-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(url);
        });

        document.getElementById("cz-import-input")?.addEventListener("change", (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const parsed = JSON.parse(String(reader.result || "{}"));
              const base = defaultProgress();
              state.progress = {
                ...base,
                ...parsed,
                settings: { ...defaultSettings(), ...(parsed.settings || {}) }
              };
              rebuildMergedData();
              state.flashcards.order = DATA.questions.map((q) => q.num);
              buildQuiz();
              applyVisualSettings();
              saveProgress();
              sfxWin();
              state.customize.statusMsg = "✓ Đã khôi phục dữ liệu sao lưu thành công!";
              slideCzSub(false);
            } catch {
              window.alert("Tệp JSON sao lưu không hợp lệ!");
            }
          };
          reader.readAsText(file);
        });
      };

      requestAnimationFrame(() => updateCustomizePill(false));
      bindCzPanelEvents();

      document.querySelectorAll("[data-cz-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const prevTab = state.customize.tab;
          const nextTab = btn.dataset.czTab;
          if (prevTab === nextTab) return;
          sfxClick();
          const dir = CZ_TAB_ORDER.indexOf(nextTab) > CZ_TAB_ORDER.indexOf(prevTab) ? "forward" : "backward";
          state.customize.tab = nextTab;
          state.customize.statusMsg = "";
          document.querySelectorAll("#cz-subtabs .subtab-btn").forEach((b) => {
            b.classList.toggle("active", b.dataset.czTab === nextTab);
          });
          updateCustomizePill(true);
          slideCzSub(dir);
        });
      });
    }
  }

  function init() {
    applyVisualSettings();
    updateHud();
    buildQuiz();

    if (window.CPQT_PIXEL_BG) {
      window.CPQT_PIXEL_BG.start();
    }

    document.querySelectorAll(".nav-btn, .bottom-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView(btn.dataset.view);
      });
    });

    document.getElementById("theme-btn")?.addEventListener("click", cyclePreset);
    document.getElementById("mobile-quiz-btn")?.addEventListener("click", () => { sfxClick(); setView("quiz"); });
    document.getElementById("menu-open-btn")?.addEventListener("click", openMobileMenu);
    document.getElementById("backdrop")?.addEventListener("click", closeMobileMenu);

    const iosModal = document.getElementById("ios-modal");
    const openIosModal = () => { closeMobileMenu(); sfxClick(); if (iosModal) iosModal.hidden = false; };
    document.getElementById("ios-guide-btn")?.addEventListener("click", openIosModal);
    document.getElementById("mobile-ios-btn")?.addEventListener("click", openIosModal);
    document.getElementById("ios-modal-close")?.addEventListener("click", () => { if (iosModal) iosModal.hidden = true; });
    iosModal?.addEventListener("click", (e) => { if (e.target === iosModal) iosModal.hidden = true; });

    if (isNativeIos()) {
      document.getElementById("ios-guide-btn")?.style.setProperty("display", "none");
      document.getElementById("mobile-ios-btn")?.style.setProperty("display", "none");
    } else if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let lastUpdateCheck = 0;
      navigator.serviceWorker.register("./sw.js").then((reg) => {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && Date.now() - lastUpdateCheck > 300000) {
            lastUpdateCheck = Date.now();
            reg.update().catch(() => {});
          }
        });
      }).catch(() => {});

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController) return;
        const pill = document.getElementById("sw-update-pill");
        if (pill) {
          pill.hidden = false;
          requestAnimationFrame(() => pill.classList.add("show"));
        }
      });

      document.getElementById("sw-update-pill")?.addEventListener("click", () => {
        sfxClick();
        location.reload();
      });
    }

    document.getElementById("reset-btn")?.addEventListener("click", () => {
      if (window.confirm("Bạn muốn đặt lại tiến độ thuộc bài & XP? (Các câu hỏi bạn tự chỉnh sửa sẽ được giữ nguyên)")) {
        const keepSettings = state.progress.settings;
        const keepCustomQ = state.progress.customQuestions;
        const keepExtraQ = state.progress.extraQuestions;
        const keepCustomQz = state.progress.customQuiz;
        state.progress = defaultProgress();
        state.progress.settings = keepSettings;
        state.progress.customQuestions = keepCustomQ;
        state.progress.extraQuestions = keepExtraQ;
        state.progress.customQuiz = keepCustomQz;
        saveProgress();
        buildQuiz();
        render(false);
      }
    });

    const modal = document.getElementById("img-modal");
    document.getElementById("img-modal-close")?.addEventListener("click", () => { if (modal) modal.hidden = true; });
    modal?.addEventListener("click", (e) => { if (e.target === modal) modal.hidden = true; });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (modal && !modal.hidden) { modal.hidden = true; return; }
        if (iosModal && !iosModal.hidden) { iosModal.hidden = true; return; }
      }
      if (state.view !== "flashcards") return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        sfxFlip();
        state.flashcards.flipped = !state.flashcards.flipped;
        document.getElementById("fc-card-el")?.classList.toggle("flipped", state.flashcards.flipped);
      } else if (e.code === "ArrowRight") {
        document.getElementById("fc-next-btn")?.click();
      } else if (e.code === "ArrowLeft") {
        document.getElementById("fc-prev-btn")?.click();
      }
    });

    render(false);
    updateLiquidPills(false);
    window.addEventListener("resize", () => updateLiquidPills(false));

    try {
      window.Capacitor?.Plugins?.SplashScreen?.hide();
    } catch {
      // ignore
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
