(function () {
  "use strict";

  const BASE_PACK = window.CPQT_STUDY_PACK || { meta: {}, days: [], questions: [], quickQuiz: [] };
  const EXTRAS = window.CPQT_STUDY_EXTRAS || { daySummaries: [], practicalByQuestion: {}, studyGuide: {} };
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
    animDur: 420,         // 0 | 280 | 420 | 550
    hzMode: "auto",       // auto | 60 | 120 | 240 (desktop only for 240Hz)
    soundFx: true,
    showHud: true
  });

  const defaultProgress = () => ({
    mastery: {},
    starred: [],
    lastQuestionNum: 1,
    lastStudiedAt: 0,
    lastStudiedMode: "study",
    quizAnswers: {},
    oralHistory: [],
    streak: { current: 0, best: 0, lastDate: "" },
    dailyQuest: { date: "", studyNums: [], quizIds: [], bonusClaimed: false },
    questBonusXp: 0,
    blitzBest: 0,
    unlockedBadges: [],
    settings: defaultSettings(),
    customQuestions: {}, // { [num]: { title, day, type, outline, keywords, html } }
    extraQuestions: [],  // [ { num, title, day, type, outline, keywords, html } ]
    customQuiz: {}       // { [id]: { day, q, opts, ans, exp } }
  });

  function mergeLoadedProgress(parsed) {
    const base = defaultProgress();
    const safe = parsed && typeof parsed === "object" ? parsed : {};
    const mergedSettings = { ...defaultSettings(), ...(safe.settings || {}) };
    if (mergedSettings.animDur === 240) mergedSettings.animDur = 420;
    if (mergedSettings.animDur === 140) mergedSettings.animDur = 280;
    const legacyStudied =
      safe.lastStudiedAt === undefined &&
      (Number(safe.lastQuestionNum) > 1 || Object.keys(safe.mastery || {}).length > 0);
    const rawStreak = safe.streak && typeof safe.streak === "object" ? safe.streak : {};
    const rawQuest = safe.dailyQuest && typeof safe.dailyQuest === "object" ? safe.dailyQuest : {};
    return {
      ...base,
      ...safe,
      lastQuestionNum: Number(safe.lastQuestionNum) || 1,
      lastStudiedAt: Number(safe.lastStudiedAt) || (legacyStudied ? 1 : 0),
      lastStudiedMode: safe.lastStudiedMode === "flashcards" ? "flashcards" : "study",
      starred: Array.isArray(safe.starred) ? safe.starred : [],
      oralHistory: Array.isArray(safe.oralHistory) ? safe.oralHistory : [],
      extraQuestions: Array.isArray(safe.extraQuestions) ? safe.extraQuestions : [],
      streak: {
        current: Number(rawStreak.current) || 0,
        best: Number(rawStreak.best) || 0,
        lastDate: typeof rawStreak.lastDate === "string" ? rawStreak.lastDate : ""
      },
      dailyQuest: {
        date: typeof rawQuest.date === "string" ? rawQuest.date : "",
        studyNums: Array.isArray(rawQuest.studyNums) ? rawQuest.studyNums : [],
        quizIds: Array.isArray(rawQuest.quizIds) ? rawQuest.quizIds : [],
        bonusClaimed: Boolean(rawQuest.bonusClaimed)
      },
      questBonusXp: Number(safe.questBonusXp) || 0,
      blitzBest: Number(safe.blitzBest) || 0,
      unlockedBadges: Array.isArray(safe.unlockedBadges) ? safe.unlockedBadges : [],
      settings: mergedSettings
    };
  }

  function loadProgress() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return defaultProgress();
      return mergeLoadedProgress(JSON.parse(raw));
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
      tab: "normal",     // normal | blitz
      dayFilter: "all",
      modeFilter: "all", // all | review
      limit: "20",       // 10 | 20 | all
      questions: [],
      index: 0,
      selected: null,
      revealed: false,
      correctCount: 0,
      answeredCount: 0,
      wrongItems: [],    // [{ item, selected }]
      blitz: {
        status: "ready", // ready | playing | done
        secondsLeft: 60,
        timerId: null,
        questions: [],
        index: 0,
        score: 0,
        combo: 0,
        maxCombo: 0,
        correctCount: 0,
        answeredCount: 0,
        wrongItems: [],
        lastFlash: null,
        isNewRecord: false
      }
    },
    summary: {
      day: 1
    },
    guide: {
      pomoSeconds: 25 * 60,
      pomoRunning: false,
      pomoTimerId: null
    },
    customize: {
      tab: "theme",     // theme | questions | quiz
      selectedQNum: 1,
      selectedQuizId: BASE_PACK.quickQuiz?.[0]?.id || "qz_d1_01",
      statusMsg: ""
    },
    session: {
      resumePromptEligible: false,
      resumePromptDismissed: false
    }
  };

  state.progress = loadProgress();
  rebuildMergedData();
  state.flashcards.order = DATA.questions.map((q) => q.num);
  {
    const initialLastQ = DATA.questions.find((q) => q.num === Number(state.progress.lastQuestionNum));
    if (initialLastQ) {
      state.study.activeNum = initialLastQ.num;
      state.study.dayFilter = String(initialLastQ.day);
    }
    state.session.resumePromptEligible = Boolean(
      Number(state.progress.lastStudiedAt) > 0 ||
      Number(state.progress.lastQuestionNum) > 1 ||
      Object.keys(state.progress.mastery || {}).length > 0
    );
  }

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

  function hasSavedStudyProgress() {
    return Boolean(
      Number(state.progress.lastStudiedAt) > 0 ||
      Number(state.progress.lastQuestionNum) > 1 ||
      Object.keys(state.progress.mastery || {}).length > 0
    );
  }

  function recordLastStudied(num, mode) {
    const q = getQuestion(num);
    if (!q) return;
    state.progress.lastQuestionNum = q.num;
    state.progress.lastStudiedAt = Date.now();
    if (mode) state.progress.lastStudiedMode = mode;
  }

  function resumeLastStudy() {
    state.session.resumePromptDismissed = true;
    const q = getQuestion(state.progress.lastQuestionNum) || DATA.questions[0];
    if (!q) return;
    if (state.progress.lastStudiedMode === "flashcards") {
      state.flashcards.dayFilter = String(q.day);
      state.flashcards.modeFilter = "all";
      state.flashcards.flipped = false;
      const cards = getFilteredFlashcards();
      const idx = cards.findIndex((c) => c.num === q.num);
      state.flashcards.index = idx >= 0 ? idx : 0;
      setView("flashcards");
      return;
    }
    setView("study", { dayFilter: q.day, activeNum: q.num, scrollToReader: true });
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
    root.classList.toggle("sky-static", !s.pixelMotion);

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

    if (window.CPQT_MOTION) {
      window.CPQT_MOTION.updateSettings({
        animDur: Number(s.animDur) || 0,
        hzMode: s.hzMode || "auto"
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

  // ==================== STREAK, QUESTS, BADGES, SUGGESTIONS & TTS ====================
  function getLocalDateStr(dateObj) {
    const d = dateObj || new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getYesterdayDateStr() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return getLocalDateStr(d);
  }

  function ensureTodayQuest() {
    const today = getLocalDateStr();
    if (!state.progress.streak || typeof state.progress.streak !== "object") {
      state.progress.streak = { current: 0, best: 0, lastDate: "" };
    }
    const st = state.progress.streak;
    if (st.lastDate && st.lastDate !== today && st.lastDate !== getYesterdayDateStr()) {
      st.current = 0;
    }
    if (!state.progress.dailyQuest || state.progress.dailyQuest.date !== today) {
      state.progress.dailyQuest = { date: today, studyNums: [], quizIds: [], bonusClaimed: false };
    }
    if (!Array.isArray(state.progress.dailyQuest.studyNums)) state.progress.dailyQuest.studyNums = [];
    if (!Array.isArray(state.progress.dailyQuest.quizIds)) state.progress.dailyQuest.quizIds = [];
    return state.progress.dailyQuest;
  }

  function touchDailyActivity(kind, itemId, originEl) {
    const today = getLocalDateStr();
    const yest = getYesterdayDateStr();
    const st = state.progress.streak || (state.progress.streak = { current: 0, best: 0, lastDate: "" });
    if (st.lastDate !== today) {
      st.current = st.lastDate === yest ? (Number(st.current) || 0) + 1 : 1;
      st.best = Math.max(Number(st.best) || 0, st.current);
      st.lastDate = today;
    }
    const quest = ensureTodayQuest();
    if (kind === "study" && itemId !== undefined && itemId !== null) {
      const n = Number(itemId);
      if (n && !quest.studyNums.includes(n)) quest.studyNums.push(n);
    } else if (kind === "quiz" && itemId !== undefined && itemId !== null) {
      const sid = String(itemId);
      if (sid && !quest.quizIds.includes(sid)) quest.quizIds.push(sid);
    }
    if (!quest.bonusClaimed && quest.studyNums.length >= 3 && quest.quizIds.length >= 10) {
      quest.bonusClaimed = true;
      state.progress.questBonusXp = (Number(state.progress.questBonusXp) || 0) + 30;
      sfxWin();
      showXpToast("🔥 Hoàn thành Nhiệm vụ ngày: +30 XP thưởng chuỗi!");
      window.CPQT_MOTION?.burstConfetti(originEl || document.getElementById("hud-box"));
    }
  }

  function isDayMastered(dayNum) {
    const dayQs = DATA.questions.filter((q) => q.day === dayNum);
    return dayQs.length > 0 && dayQs.every((q) => getMastery(q.num) === "mastered");
  }

  function evaluateAchievements(originEl) {
    const defs = EXTRAS.achievements || [];
    if (!defs.length) return;
    if (!Array.isArray(state.progress.unlockedBadges)) state.progress.unlockedBadges = [];
    const st = computeStats();
    const streakNow = Number(state.progress.streak?.current) || 0;
    const streakBest = Number(state.progress.streak?.best) || 0;
    const blitzBest = Number(state.progress.blitzBest) || 0;

    const checks = {
      first_step: st.mastered >= 1,
      streak_3: streakNow >= 3 || streakBest >= 3,
      unclos_pro: isDayMastered(6) && isDayMastered(7),
      vienna_ambassador: isDayMastered(2) && isDayMastered(3) && isDayMastered(8),
      jus_cogens_keeper: isDayMastered(4) && isDayMastered(10),
      quiz_gladiator: blitzBest >= 100 || st.quizCorrect >= 25,
      master_50: st.total > 0 && st.mastered >= Math.ceil(st.total * 0.5),
      grandmaster_100: st.total > 0 && st.mastered >= st.total
    };

    const newlyUnlocked = [];
    defs.forEach((b) => {
      if (checks[b.id] && !state.progress.unlockedBadges.includes(b.id)) {
        state.progress.unlockedBadges.push(b.id);
        newlyUnlocked.push(b);
      }
    });

    if (newlyUnlocked.length > 0) {
      const badge = newlyUnlocked[0];
      sfxWin();
      showXpToast(`🏅 Mở khóa huy hiệu: ${badge.icon} ${badge.title}!`);
      window.CPQT_MOTION?.burstConfetti(originEl || document.getElementById("hud-box"));
    }
  }

  function getForgettableSuggestions() {
    const picked = new Map();
    DATA.questions.forEach((q) => {
      if (picked.size < 3 && getMastery(q.num) === "vague") {
        picked.set(q.num, { q, reason: "🤔 Đang mơ hồ", badgeCls: "badge-warning" });
      }
    });

    if (picked.size < 3) {
      const wrongDayOrder = [];
      const wrongAnswers = state.progress.quizAnswers || {};
      DATA.quickQuiz.forEach((qz) => {
        if (wrongAnswers[qz.id] && wrongAnswers[qz.id].correct === false && !wrongDayOrder.includes(qz.day)) {
          wrongDayOrder.push(qz.day);
        }
      });
      wrongDayOrder.forEach((dayNum) => {
        if (picked.size >= 3) return;
        const candidates = DATA.questions.filter((q) => q.day === dayNum && !picked.has(q.num));
        const pick = candidates.find((q) => getMastery(q.num) !== "mastered") || candidates[0];
        if (pick) {
          picked.set(pick.num, { q: pick, reason: `❌ Từng sai Test Ngày ${dayNum}`, badgeCls: "badge-primary" });
        }
      });
    }

    if (picked.size < 3) {
      (state.progress.starred || []).forEach((num) => {
        if (picked.size >= 3 || picked.has(num)) return;
        const q = getQuestion(num);
        if (q && getMastery(num) !== "mastered") {
          picked.set(num, { q, reason: "⭐ Đã gắn sao", badgeCls: "" });
        }
      });
    }

    return Array.from(picked.values()).slice(0, 3);
  }

  function normalizeViSpeechText(raw) {
    if (!raw) return "";
    let t = String(raw)
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/gi, " và ")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s*&\s*/g, " và ")
      .replace(/\s*\+\s*/g, " cộng ")
      .replace(/[↔→←↗↘·•|–—]+/g, ", ")
      .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, "ngày $1 tháng $2 năm $3")
      .replace(/\b(\d{1,2})\/(\d{4})\b/g, "tháng $1 năm $2")
      .replace(/\bvs\.?\b/gi, " đối chiếu với ")
      .replace(/\bJus\s+cogens\b/gi, "quy phạm mệnh lệnh chung giút cô gien")
      .replace(/\bDe\s+jure\b/gi, "công nhận chính thức đơ giu rê")
      .replace(/\bDe\s+facto\b/gi, "công nhận thực tế đơ phắc tô")
      .replace(/\bAd\s+hoc\b/gi, "công nhận vụ việc át hốc")
      .replace(/\bMontevideo\b/gi, "Mông tê vi đê ô")
      .replace(/([\p{L}])\s*\/\s*([\p{L}])/gu, "$1 hoặc $2")
      .replace(/\bUNCLOS\s*1982\b/g, "Công ước Luật Biển năm 1982")
      .replace(/\bUNCLOS\b/g, "Công ước Luật Biển")
      .replace(/\bVCLT\s*1969\b/g, "Công ước Viên năm 1969")
      .replace(/\bVCLT\b/g, "Công ước Viên")
      .replace(/\bTTQT\s*2020\b/g, "Thỏa thuận quốc tế năm 2020")
      .replace(/\bĐ\.(\s*\d+)/g, "Điều $1")
      .replace(/\bK\.(\s*\d+)/g, "Khoản $1")
      .replace(/(\d+)\s*nm\b/g, "$1 hải lý")
      .replace(/\bC(\d+)\b/g, "Câu $1");
    const abbr = [
      ["VPPLQT", "vi phạm pháp luật quốc tế"],
      ["TNPLQT", "trách nhiệm pháp lý quốc tế"],
      ["CQTPQT", "cơ quan tài phán quốc tế"],
      ["PLQT", "pháp luật quốc tế"],
      ["PLQG", "pháp luật quốc gia"],
      ["ĐƯQT", "Điều ước quốc tế"],
      ["TTQT", "Thỏa thuận quốc tế"],
      ["TQQT", "tập quán quốc tế"],
      ["TCQT", "tổ chức quốc tế"],
      ["CPQT", "Công pháp quốc tế"],
      ["QPPL", "quy phạm pháp luật"],
      ["TNPL", "trách nhiệm pháp lý"],
      ["CSPL", "cơ sở pháp lý"],
      ["HĐBA", "Hội đồng Bảo an"],
      ["ITLOS", "Tòa án Luật Biển Quốc tế"],
      ["CLCS", "Ủy ban Ranh giới Thềm lục địa"],
      ["EVFTA", "Hiệp định thương mại tự do Việt Nam và Liên minh Châu Âu"],
      ["CPTPP", "Hiệp định Đối tác Toàn diện và Tiến bộ xuyên Thái Bình Dương"],
      ["BBNJ", "Hiệp định đa dạng sinh học biển cả"],
      ["LQT", "Luật Quốc tế"],
      ["LQG", "Luật Quốc gia"],
      ["LHQ", "Liên Hợp Quốc"],
      ["ICJ", "Tòa án Công lý Quốc tế"],
      ["PCA", "Tòa Trọng tài Thường trực"],
      ["ICC", "Tòa án Hình sự Quốc tế"],
      ["EEZ", "vùng đặc quyền kinh tế"],
      ["IGO", "tổ chức liên chính phủ"],
      ["WTO", "Tổ chức Thương mại Thế giới"],
      ["MFN", "đãi ngộ tối huệ quốc"],
      ["EU", "Liên minh Châu Âu"],
      ["QG", "quốc gia"],
      ["VN", "Việt Nam"]
    ];
    for (let i = 0; i < abbr.length; i++) {
      const k = abbr[i][0];
      const v = abbr[i][1];
      t = t.replace(new RegExp(`(^|[^\\p{L}\\p{N}_])${k}(?=[^\\p{L}\\p{N}_]|$)`, "gu"), `$1${v}`);
    }
    return t.replace(/\s+/g, " ").trim();
  }

  const CPQT_TTS = {
    activeKey: "",
    audioEl: null,
    initVoices() {
      try {
        window.speechSynthesis?.getVoices?.();
      } catch {
        // ignore
      }
    },
    findStrictViVoice() {
      try {
        const voices = window.speechSynthesis?.getVoices?.() || [];
        return (
          voices.find((v) => /^vi([-_]|$)/i.test(v.lang || "")) ||
          voices.find((v) => /tiếng\s*việt|vietnam|hoaimy|namminh|linh/i.test(v.name || "")) ||
          null
        );
      } catch {
        return null;
      }
    },
    stop() {
      this.activeKey = "";
      if (this.audioEl) {
        try {
          this.audioEl.onended = null;
          this.audioEl.onerror = null;
          this.audioEl.pause();
          this.audioEl.currentTime = 0;
        } catch {
          // ignore
        }
        this.audioEl = null;
      }
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
      document.querySelectorAll(".tts-btn.is-speaking").forEach((btn) => {
        btn.classList.remove("is-speaking");
        btn.textContent = btn.dataset.idleLabel || "🔊 Nghe";
      });
    },
    speakStrictVietnamese(key, text, btnEl) {
      const clean = normalizeViSpeechText(text);
      if (!clean) return false;
      if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") {
        this.stop();
        showXpToast("Trình duyệt hiện tại không có bộ đọc Tiếng Việt cho văn bản này.");
        return false;
      }
      const viVoice = this.findStrictViVoice();
      if (!viVoice) {
        this.stop();
        showXpToast("Trình duyệt chưa có giọng Tiếng Việt cho câu tự sửa (hãy dùng Edge/Safari hoặc khôi phục câu gốc).");
        return false;
      }
      try {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.voice = viVoice;
        utter.lang = viVoice.lang || "vi-VN";
        utter.rate = 1.02;
        this.activeKey = key;
        if (btnEl) {
          btnEl.classList.add("is-speaking");
          btnEl.textContent = "⏹️ Dừng đọc";
        }
        utter.onend = () => { if (this.activeKey === key) this.stop(); };
        utter.onerror = () => { if (this.activeKey === key) this.stop(); };
        window.speechSynthesis.speak(utter);
        return true;
      } catch {
        this.stop();
        showXpToast("Không thể khởi động giọng đọc Tiếng Việt trên thiết bị này.");
        return false;
      }
    },
    toggle(key, text, btnEl, opts) {
      if (this.activeKey === key) {
        this.stop();
        return false;
      }
      this.stop();
      const audioUrl = opts?.audioUrl || "";
      if (audioUrl) {
        try {
          const audio = new Audio(audioUrl);
          this.activeKey = key;
          this.audioEl = audio;
          if (btnEl) {
            btnEl.classList.add("is-speaking");
            btnEl.textContent = "⏹️ Dừng đọc";
          }
          audio.onended = () => { if (this.activeKey === key) this.stop(); };
          audio.onerror = () => {
            if (this.activeKey !== key) return;
            this.audioEl = null;
            this.speakStrictVietnamese(key, text, btnEl);
          };
          const playPromise = audio.play();
          if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
              if (this.activeKey === key) {
                this.audioEl = null;
                this.speakStrictVietnamese(key, text, btnEl);
              }
            });
          }
          return true;
        } catch {
          this.audioEl = null;
        }
      }
      return this.speakStrictVietnamese(key, text, btnEl);
    }
  };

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
    const bonusXp = Number(state.progress.questBonusXp) || 0;
    const xp = mastered * 10 + quizCorrect * 5 + bonusXp;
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
    const streakNow = Number(state.progress.streak?.current) || 0;

    if (lvEl) lvEl.textContent = `LV.${st.level} · ${st.rank}`;
    if (pctEl) pctEl.textContent = `${st.pct}%`;
    if (barEl) barEl.style.width = `${st.pct}%`;
    if (legEl) {
      legEl.textContent = streakNow > 0
        ? `${st.mastered}/${st.total} thuộc · ${st.xp} XP · 🔥 ${streakNow}d`
        : `${st.mastered}/${st.total} đã thuộc · ${st.xp} XP`;
    }
    if (mobTitle) mobTitle.textContent = state.progress.settings.showHud ? `CPQT · LV.${st.level}` : "CPQT QUEST";
  }

  const VIEW_ORDER = ["roadmap", "study", "summary", "flashcards", "oral", "quiz", "guide", "customize"];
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
      const motion = window.CPQT_MOTION;
      const canAnimate = Boolean(animate && state.progress.settings.animDur > 0);

      const navPill = document.getElementById("nav-liquid-pill");
      const activeNav = document.querySelector("#nav-list .nav-btn.active");
      if (navPill && activeNav && activeNav.offsetHeight > 0) {
        if (motion?.springMovePill) {
          motion.springMovePill(navPill, { x: 0, y: activeNav.offsetTop, h: activeNav.offsetHeight }, canAnimate);
        } else {
          if (!canAnimate) navPill.style.transition = "none";
          navPill.style.transform = `translate3d(0, ${activeNav.offsetTop}px, 0)`;
          navPill.style.height = `${activeNav.offsetHeight}px`;
          if (!canAnimate) { void navPill.offsetWidth; navPill.style.transition = ""; }
        }
      }

      const bottomPill = document.getElementById("bottom-liquid-pill");
      const activeBottom = document.querySelector("#bottom-tabbar .bottom-tab-btn.active");
      if (bottomPill) {
        const bIdx = BOTTOM_VIEWS.indexOf(state.view);
        if (bIdx >= 0 && activeBottom && activeBottom.offsetWidth > 0) {
          bottomPill.style.opacity = "1";
          const targetX = Math.max(0, activeBottom.offsetLeft - 6);
          if (motion?.springMovePill) {
            motion.springMovePill(bottomPill, { x: targetX, y: 0, w: activeBottom.offsetWidth }, canAnimate);
          } else {
            if (!canAnimate) bottomPill.style.transition = "none";
            bottomPill.style.transform = `translate3d(${targetX}px, 0, 0)`;
            bottomPill.style.width = `${activeBottom.offsetWidth}px`;
            if (!canAnimate) { void bottomPill.offsetWidth; bottomPill.style.transition = ""; }
          }
        } else {
          bottomPill.style.opacity = "0";
        }
      }

      if (canAnimate && !motion?.springMovePill) {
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
      const motion = window.CPQT_MOTION;
      const canAnimate = Boolean(animate && state.progress.settings.animDur > 0);
      if (motion?.springMovePill) {
        motion.springMovePill(
          czPill,
          { x: activeSub.offsetLeft, y: activeSub.offsetTop, w: activeSub.offsetWidth, h: activeSub.offsetHeight },
          canAnimate
        );
      } else {
        if (!canAnimate) czPill.style.transition = "none";
        czPill.style.transform = `translate3d(${activeSub.offsetLeft}px, ${activeSub.offsetTop}px, 0)`;
        czPill.style.width = `${activeSub.offsetWidth}px`;
        czPill.style.height = `${activeSub.offsetHeight}px`;
        if (!canAnimate) {
          void czPill.offsetWidth;
          czPill.style.transition = "";
        } else {
          clearTimeout(czGlideTimer);
          czPill.classList.add("is-gliding");
          czGlideTimer = setTimeout(() => czPill.classList.remove("is-gliding"), 260);
        }
      }
    }
  }

  function setView(viewName, opts) {
    const prevView = state.view;
    const prevIdx = VIEW_ORDER.indexOf(prevView);
    const nextIdx = VIEW_ORDER.indexOf(viewName);
    const dir = prevView === viewName ? false : nextIdx >= prevIdx ? "forward" : "backward";

    CPQT_TTS.stop();
    if (prevView === "quiz" && viewName !== "quiz") {
      stopBlitzTimer();
    }

    state.view = viewName;
    if (opts) {
      if (opts.dayFilter !== undefined) state.study.dayFilter = String(opts.dayFilter);
      if (opts.activeNum !== undefined) {
        state.study.activeNum = Number(opts.activeNum);
        recordLastStudied(state.study.activeNum, "study");
        touchDailyActivity("study", state.study.activeNum);
        state.study.answerRevealed = !state.study.recallMode;
        evaluateAchievements();
        saveProgress();
      } else if (viewName === "study") {
        const list = getFilteredStudyQuestions();
        const cur = list.find((q) => q.num === state.study.activeNum) || list[0];
        if (cur) {
          state.study.activeNum = cur.num;
          recordLastStudied(cur.num, "study");
          touchDailyActivity("study", cur.num);
          evaluateAchievements();
          saveProgress();
        }
      }
      if (opts.quizDay !== undefined) {
        state.quiz.dayFilter = String(opts.quizDay);
        buildQuiz();
      }
      if (opts.summaryDay !== undefined) {
        state.summary.day = Number(opts.summaryDay) || 1;
      }
      if (opts.customizeTab !== undefined) {
        state.customize.tab = opts.customizeTab;
      }
      if (opts.customizeQNum !== undefined) {
        state.customize.tab = "questions";
        state.customize.selectedQNum = Number(opts.customizeQNum);
      }
    } else if (viewName === "study") {
      const list = getFilteredStudyQuestions();
      const cur = list.find((q) => q.num === state.study.activeNum) || list[0];
      if (cur) {
        state.study.activeNum = cur.num;
        recordLastStudied(cur.num, "study");
        touchDailyActivity("study", cur.num);
        evaluateAchievements();
        saveProgress();
      }
    }

    document.querySelectorAll(".nav-btn, .bottom-tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.getElementById("mobile-summary-btn")?.classList.toggle("active", viewName === "summary");
    document.getElementById("mobile-guide-btn")?.classList.toggle("active", viewName === "guide");
    document.getElementById("mobile-quiz-btn")?.classList.toggle("active", viewName === "quiz");
    updateLiquidPills(true);
    closeMobileMenu();
    if (window.scrollY > 8) {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    render(dir);
    if (opts?.scrollToReader && window.innerWidth <= 980) {
      requestAnimationFrame(() => {
        document.getElementById("reader-stage")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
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
    const quest = ensureTodayQuest();
    const streakNow = Number(state.progress.streak?.current) || 0;
    const streakBest = Number(state.progress.streak?.best) || 0;
    const qStudyCnt = quest.studyNums.length;
    const qQuizCnt = quest.quizIds.length;
    const qStudyPct = Math.min(100, Math.round((qStudyCnt / 3) * 100));
    const qQuizPct = Math.min(100, Math.round((qQuizCnt / 10) * 100));

    const streakQuestHtml = `
      <section class="card streak-quest-card" id="streak-quest-card">
        <div class="streak-badge-box">
          <div class="streak-num">🔥 ${streakNow}</div>
          <div class="streak-label">Chuỗi ngày · Kỷ lục ${streakBest}</div>
        </div>
        <div>
          <div class="quest-head">
            <strong>🎯 Nhiệm vụ hôm nay (Thưởng +30 XP chuỗi)</strong>
            <span class="badge ${quest.bonusClaimed ? "badge-success" : "badge-warning"}">
              ${quest.bonusClaimed ? "✅ Đã nhận +30 XP" : "Chưa hoàn thành"}
            </span>
          </div>
          <div class="quest-prog-row">
            <div class="quest-task-pill ${qStudyCnt >= 3 ? "done" : ""}">
              <div>📖 Học / Lật thẻ: <strong>${Math.min(3, qStudyCnt)}/3</strong> câu</div>
              <div class="quest-mini-bar"><div class="quest-mini-fill" style="width:${qStudyPct}%"></div></div>
            </div>
            <div class="quest-task-pill ${qQuizCnt >= 10 ? "done" : ""}">
              <div>⚡ Trả lời Test nhanh: <strong>${Math.min(10, qQuizCnt)}/10</strong> câu</div>
              <div class="quest-mini-bar"><div class="quest-mini-fill" style="width:${qQuizPct}%"></div></div>
            </div>
          </div>
        </div>
      </section>
    `;

    const forgotItems = getForgettableSuggestions();
    const forgotHtml = forgotItems.length
      ? `
        <section class="card forgot-review-card" id="forgot-review-card">
          <div class="quest-head">
            <strong>🧠 Gợi ý ôn câu hay quên đầu phiên (${forgotItems.length} câu ưu tiên)</strong>
            <span class="page-sub" style="margin:0; font-size:0.8rem;">Lọc tự động từ câu 🤔 Mơ hồ, ngày từng sai Test &amp; câu gắn sao</span>
          </div>
          <div class="review-suggest-grid">
            ${forgotItems
              .map(
                ({ q, reason, badgeCls }) => `
                <div class="review-suggest-item">
                  <div>
                    <div style="display:flex; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-bottom:6px;">
                      <span class="badge badge-primary">Câu ${q.num} · Ngày ${q.day}</span>
                      <span class="badge ${badgeCls}">${escapeHtml(reason)}</span>
                    </div>
                    <div class="review-suggest-title">${escapeHtml(q.title)}</div>
                  </div>
                  <div style="display:flex; gap:6px;">
                    <button type="button" class="btn btn-primary btn-sm" data-review-study="${q.num}" style="flex:1;">📖 Ôn ngay</button>
                    <button type="button" class="btn btn-outline btn-sm" data-review-fc="${q.num}" style="flex:1;">🗂️ Lật thẻ</button>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

    const badgeDefs = EXTRAS.achievements || [];
    const unlockedIds = state.progress.unlockedBadges || [];
    const badgesHtml = badgeDefs.length
      ? `
        <section class="card badges-card" id="badges-shelf-card">
          <div class="quest-head">
            <h3 style="margin:0;">🏅 Huy hiệu Thành tựu Pixel (${unlockedIds.length}/${badgeDefs.length})</h3>
            <span class="badge ${unlockedIds.length === badgeDefs.length ? "badge-success" : "badge-primary"}">Kỷ lục Blitz: ${Number(state.progress.blitzBest) || 0} điểm</span>
          </div>
          <div class="badges-grid">
            ${badgeDefs
              .map((b) => {
                const ok = unlockedIds.includes(b.id);
                return `
                  <div class="badge-tile ${ok ? "unlocked" : "locked"}" title="${escapeHtml(b.desc)}">
                    <div class="badge-icon">${b.icon}</div>
                    <div class="badge-meta">
                      <div class="badge-name">${escapeHtml(b.title)}</div>
                      <div class="badge-desc">${escapeHtml(b.desc)}</div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `
      : "";

    const lastQ = getQuestion(state.progress.lastQuestionNum) || DATA.questions[0];
    const showPrompt =
      state.session.resumePromptEligible &&
      !state.session.resumePromptDismissed &&
      hasSavedStudyProgress() &&
      Boolean(lastQ);
    const resumeModeLabel = state.progress.lastStudiedMode === "flashcards" ? "🗂️ Thẻ lật" : "📖 Học bài";
    const resumePromptHtml = showPrompt
      ? `
        <section class="card resume-prompt-card anim-soft-reveal" id="resume-prompt-card" aria-live="polite">
          <div class="resume-prompt-body">
            <div class="resume-prompt-badges">
              <span class="badge badge-primary">📌 Tiếp tục buổi học</span>
              <span class="badge">${resumeModeLabel}</span>
            </div>
            <h2 class="resume-prompt-title">
              Bạn đang học đến <strong>Câu ${lastQ.num} Ngày ${lastQ.day}</strong>, bạn có muốn tiếp tục không?
            </h2>
            <p class="resume-prompt-sub">${escapeHtml(lastQ.title)}</p>
          </div>
          <div class="resume-prompt-actions">
            <button type="button" class="btn btn-primary" id="resume-yes-btn">✅ Có</button>
            <button type="button" class="btn btn-outline" id="resume-no-btn">Không</button>
          </div>
        </section>
      `
      : "";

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
              <button class="btn btn-outline btn-sm" data-summary-day="${d.day}">
                📋 Tóm tắt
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
      ${resumePromptHtml}
      <div class="hero-banner">
        <div style="max-width:650px;">
          <div class="badge badge-primary" style="margin-bottom:8px;">
            ⚔️ ${st.rank} · LV.${st.level} · ${st.xp} XP
          </div>
          <h1 class="page-title">Lộ trình 10 ngày chinh phục Công pháp quốc tế</h1>
          <p class="page-sub">${st.total} câu hỏi chuẩn vấn đáp ĐH Luật Hà Nội — học từng chặng, tóm tắt theo ngày, ví dụ thực tiễn quốc tế &amp; tùy biến câu hỏi.</p>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px; min-width:230px;">
          <button class="btn btn-primary" id="hero-continue-btn">
            ▶ Tiếp tục: Câu ${lastQ?.num || 1} (Ngày ${lastQ?.day || 1})
          </button>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-outline btn-sm" id="hero-summary-btn" style="flex:1;">📋 Tóm tắt</button>
            <button class="btn btn-outline btn-sm" id="hero-guide-btn" style="flex:1;">🧭 Hướng dẫn</button>
          </div>
          <div style="display:flex; gap:8px;">
            <button class="btn btn-outline btn-sm" id="hero-oral-btn" style="flex:1;">🎙️ Thi Vấn đáp</button>
            <button class="btn btn-outline btn-sm" id="hero-custom-btn" style="flex:1;">🎛️ Tinh chỉnh</button>
          </div>
        </div>
      </div>

      ${streakQuestHtml}
      ${forgotHtml}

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

      ${badgesHtml}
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
    const practicalList = (EXTRAS.practicalByQuestion && EXTRAS.practicalByQuestion[current.num]) || [];
    const practicalHtml =
      showAnswer && practicalList.length
        ? `
          <div class="realworld-section anim-soft-reveal">
            <div class="realworld-head">
              <span>🌍 Ví dụ thực tiễn quốc tế liên hệ (Lấy điểm cộng Vấn đáp)</span>
              <span class="badge">${practicalList.length} vụ việc</span>
            </div>
            <div class="realworld-grid">
              ${practicalList
                .map(
                  (ex) => `
                  <div class="realworld-card">
                    <div class="realworld-card-top">
                      <span class="realworld-title">${escapeHtml(ex.title)}</span>
                      <span class="badge badge-primary">${escapeHtml(ex.tag)}</span>
                    </div>
                    <p class="realworld-body">${escapeHtml(ex.summary)}</p>
                  </div>
                `
                )
                .join("")}
            </div>
          </div>
        `
        : "";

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
              <button type="button" class="btn btn-sm btn-outline tts-btn" id="study-tts-btn" data-idle-label="🔊 Nghe" title="Nghe khung ý bằng giọng đọc tiếng Việt">
                🔊 Nghe
              </button>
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
          ${practicalHtml}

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
        <div style="text-align:center; color:var(--text-soft); font-size:0.9rem; display:flex; align-items:center; justify-content:center; flex-wrap:wrap; gap:6px;">
          <span>Thẻ <strong>${state.flashcards.index + 1} / ${cards.length}</strong> · Ngày ${q.day}</span>
          ${m === "mastered" ? `<span class="badge badge-success">✓ Đã thuộc</span>` : m === "vague" ? `<span class="badge badge-warning">🤔 Mơ hồ</span>` : ""}
          <button type="button" class="btn btn-sm btn-outline tts-btn" id="fc-tts-btn" data-idle-label="🔊 Nghe" style="padding:2px 9px; font-size:0.75rem;">🔊 Nghe</button>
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

        <div class="fc-actions">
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

  // ==================== VIEW 5: QUICK QUIZ & SPEED BLITZ ====================
  function getBlitzMultiplier(combo) {
    if (combo >= 10) return 5;
    if (combo >= 6) return 3;
    if (combo >= 3) return 2;
    return 1;
  }

  function stopBlitzTimer() {
    if (state.quiz.blitz.timerId) {
      clearInterval(state.quiz.blitz.timerId);
      state.quiz.blitz.timerId = null;
    }
  }

  function resetBlitz(autoplay) {
    stopBlitzTimer();
    let pool = DATA.quickQuiz.filter((x) => state.quiz.dayFilter === "all" || x.day === Number(state.quiz.dayFilter));
    if (!pool.length) pool = DATA.quickQuiz.slice();
    state.quiz.blitz = {
      status: autoplay ? "playing" : "ready",
      secondsLeft: 60,
      timerId: null,
      questions: shuffle(pool),
      index: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      correctCount: 0,
      answeredCount: 0,
      wrongItems: [],
      lastFlash: null,
      isNewRecord: false
    };
  }

  function finishBlitz(originEl) {
    stopBlitzTimer();
    const b = state.quiz.blitz;
    if (b.status === "done") return;
    b.status = "done";
    const prevBest = Number(state.progress.blitzBest) || 0;
    b.isNewRecord = b.score > prevBest && b.score > 0;
    if (b.score > prevBest) state.progress.blitzBest = b.score;
    evaluateAchievements(originEl);
    saveProgress();
    updateHud();
    if (b.isNewRecord || b.score >= 80) {
      sfxWin();
      if (b.isNewRecord) showXpToast(`🏆 Kỷ lục Đấu trường mới: ${b.score} điểm!`);
      window.CPQT_MOTION?.burstConfetti(originEl || document.getElementById("qz-sub-stage"));
    }
    if (state.view === "quiz" && state.quiz.tab === "blitz") {
      const st = document.getElementById("qz-sub-stage");
      if (st) {
        runCanvaSlide(st, "sub-pane", renderQuizBody(), false, state.quiz.rebindSubFn);
      } else {
        render(false);
      }
    }
  }

  function startBlitz() {
    resetBlitz(true);
    state.quiz.blitz.timerId = setInterval(() => {
      if (state.view !== "quiz" || state.quiz.tab !== "blitz" || state.quiz.blitz.status !== "playing") {
        stopBlitzTimer();
        return;
      }
      state.quiz.blitz.secondsLeft = Math.max(0, state.quiz.blitz.secondsLeft - 1);
      const clockEl = document.getElementById("blitz-clock");
      if (clockEl) {
        clockEl.textContent = `${state.quiz.blitz.secondsLeft}s`;
        clockEl.classList.toggle("urgent", state.quiz.blitz.secondsLeft <= 10);
      }
      if (state.quiz.blitz.secondsLeft <= 0) {
        finishBlitz(document.getElementById("qz-sub-stage"));
      }
    }, 1000);
  }

  function renderBlitzBody() {
    const b = state.quiz.blitz;
    const best = Number(state.progress.blitzBest) || 0;
    const letters = ["A", "B", "C", "D"];

    if (b.status === "ready") {
      return `
        <div class="card" style="max-width:760px; text-align:center; padding:30px 22px;">
          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
            <span class="badge badge-primary">⚡ Đấu trường phản xạ 60 giây</span>
            <span class="badge badge-warning">🏆 Kỷ lục cá nhân: ${best} điểm</span>
          </div>
          <h2 style="margin:6px 0 8px;">Sẵn sàng bứt tốc Active Recall?</h2>
          <p class="page-sub" style="max-width:560px; margin:0 auto 16px;">
            Trả lời liên tiếp càng nhanh Combo càng cao: <strong>3 câu x2 (20đ)</strong> · <strong>6 câu x3 (30đ)</strong> · <strong>10 câu x5 (50đ)</strong>. Trả lời sai sẽ ngắt chuỗi Combo.
          </p>
          <button type="button" class="btn btn-primary" id="blitz-start-btn">⚡ Bắt đầu 60 giây ngay</button>
        </div>
      `;
    }

    if (b.status === "done") {
      const reviewHtml = b.wrongItems.length
        ? `
          <div class="quiz-review-list">
            <h3 style="margin:8px 0 4px; font-size:1rem;">📌 Điểm lại ${b.wrongItems.length} câu chưa đúng</h3>
            ${b.wrongItems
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
          <div style="display:flex; justify-content:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
            <span class="badge ${b.isNewRecord ? "badge-success" : "badge-primary"}">${b.isNewRecord ? "🏆 KỶ LỤC MỚI!" : "⚡ Hết 60 giây!"}</span>
            <span class="badge">Kỷ lục: ${best} điểm</span>
          </div>
          <h2 style="margin:6px 0 8px;">Tổng kết: ${b.score} điểm</h2>
          <p class="page-sub" style="margin-bottom:16px;">
            Đúng <strong>${b.correctCount}/${b.answeredCount}</strong> câu · Combo tối đa <strong>${b.maxCombo}x</strong> (hệ số x${getBlitzMultiplier(b.maxCombo)})
          </p>
          <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:10px;">
            <button type="button" class="btn btn-primary" id="blitz-restart-btn">⚡ Đấu lại 60 giây</button>
          </div>
          ${reviewHtml}
        </div>
      `;
    }

    if (!b.questions.length || b.index >= b.questions.length) {
      let pool = DATA.quickQuiz.filter((x) => state.quiz.dayFilter === "all" || x.day === Number(state.quiz.dayFilter));
      if (!pool.length) pool = DATA.quickQuiz.slice();
      b.questions = shuffle(pool);
      b.index = 0;
    }
    const item = b.questions[b.index];
    const mult = getBlitzMultiplier(b.combo);

    return `
      <div class="card" style="max-width:760px;">
        <div class="blitz-hud">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span class="blitz-timer ${b.secondsLeft <= 10 ? "urgent" : ""}" id="blitz-clock">${b.secondsLeft}s</span>
            <span class="badge badge-primary">Điểm: ${b.score}</span>
            <span class="combo-pill ${mult >= 2 ? "hot" : ""}">🔥 ${b.combo} chuỗi · x${mult}</span>
            <span class="badge">Đúng: ${b.correctCount}/${b.answeredCount}</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="blitz-stop-btn">🏁 Kết thúc</button>
        </div>
        ${
          b.lastFlash
            ? `<div style="margin-bottom:10px; font-size:0.84rem; font-weight:800; color:${b.lastFlash.ok ? "var(--success)" : "var(--danger)"};">${
                b.lastFlash.ok
                  ? `✅ +${b.lastFlash.pts} điểm (x${b.lastFlash.mult})!`
                  : `❌ Chưa đúng — Đáp án: ${escapeHtml(b.lastFlash.answerText)}`
              }</div>`
            : ""
        }
        <div style="margin-bottom:8px;">
          <span class="badge">Câu #${b.answeredCount + 1} · Ngày ${item.day}</span>
        </div>
        <h3 style="margin:0 0 14px; font-size:1.08rem;">${escapeHtml(item.q)}</h3>
        <div>
          ${item.opts
            .map((opt, idx) => `<button type="button" class="opt-btn" data-blitz-opt="${idx}"><span class="opt-letter">${letters[idx]}</span><span>${escapeHtml(opt)}</span></button>`)
            .join("")}
        </div>
      </div>
    `;
  }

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
    if (state.quiz.tab === "blitz") {
      return renderBlitzBody();
    }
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
    const isBlitz = state.quiz.tab === "blitz";

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">Test nhanh Active Recall (${DATA.quickQuiz.length} câu)</h1>
          <p class="page-sub">Luyện theo lượt hoặc thử thách phản xạ Đấu trường 60 giây với Combo nhân điểm.</p>
        </div>
      </div>
      <div class="quiz-mode-tabs">
        <button type="button" class="quiz-mode-tab ${!isBlitz ? "active" : ""}" id="qz-tab-normal">📝 Test theo lượt</button>
        <button type="button" class="quiz-mode-tab ${isBlitz ? "active" : ""}" id="qz-tab-blitz">⚡ Đấu trường 60s</button>
      </div>
      <div class="toolbar">
        <select class="select" id="qz-day-filter">
          <option value="all" ${state.quiz.dayFilter === "all" ? "selected" : ""}>Tổng hợp cả 10 ngày (${DATA.quickQuiz.length} câu)</option>
          ${dayOpts}
        </select>
        ${
          !isBlitz
            ? `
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
            `
            : ""
        }
      </div>
      <div class="sub-stage" id="qz-sub-stage">
        <div class="sub-pane is-incoming is-settled">${renderQuizBody()}</div>
      </div>
    `;
  }

  // ==================== VIEW 5B: DAILY SUMMARY ====================
  function renderSummaryBody() {
    const dayNum = Number(state.summary.day) || 1;
    const sum = (EXTRAS.daySummaries || []).find((x) => x.day === dayNum) || (EXTRAS.daySummaries || [])[0];
    if (!sum) {
      return `<div class="card"><p style="margin:0;">Đang cập nhật dữ liệu tóm tắt cho ngày ${dayNum}.</p></div>`;
    }

    const dayQuestions = DATA.questions.filter((q) => q.day === sum.day);
    const dayMastered = dayQuestions.filter((q) => getMastery(q.num) === "mastered").length;
    const firstQ = dayQuestions[0]?.num || 1;

    const cmpHtml = sum.comparisons
      ? `
        <div class="card summary-card-hover">
          <h3 style="margin-top:0;">⚖️ ${escapeHtml(sum.comparisons.title)}</h3>
          <div style="overflow-x:auto;">
            <table class="cmp-table">
              <thead>
                <tr>
                  <th style="width:24%;">Tiêu chí</th>
                  <th>${escapeHtml(sum.comparisons.leftLabel)}</th>
                  <th>${escapeHtml(sum.comparisons.rightLabel)}</th>
                </tr>
              </thead>
              <tbody>
                ${sum.comparisons.rows
                  .map(
                    (row) => `
                      <tr>
                        <td><strong>${escapeHtml(row[0])}</strong></td>
                        <td>${escapeHtml(row[1])}</td>
                        <td>${escapeHtml(row[2])}</td>
                      </tr>
                    `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      `
      : "";

    const realWorldHtml = (sum.realWorldExamples || []).length
      ? `
        <div class="card summary-card-hover">
          <h3 style="margin-top:0;">🌍 Ví dụ thực tiễn quốc tế hiện đại áp dụng cho Ngày ${sum.day}</h3>
          <div class="realworld-grid">
            ${sum.realWorldExamples
              .map(
                (ex) => `
                  <div class="realworld-card">
                    <div class="realworld-card-top">
                      <span class="realworld-title">${escapeHtml(ex.title)}</span>
                      <span class="badge badge-primary">${escapeHtml(ex.year)}</span>
                    </div>
                    <div class="realworld-meta">📌 CSPL: ${escapeHtml(ex.legalBasis)}</div>
                    <p class="realworld-body">${escapeHtml(ex.summary)}</p>
                    ${
                      (ex.applyToQuestions || []).length
                        ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">
                            ${ex.applyToQuestions
                              .map((qn) => `<button type="button" class="summary-q-jump" data-jump-q="${qn}">Xem Câu ${qn} ↗</button>`)
                              .join("")}
                          </div>`
                        : ""
                    }
                  </div>
                `
              )
              .join("")}
          </div>
        </div>
      `
      : "";

    return `
      <div class="summary-grid">
        <div class="card summary-hero summary-card-hover">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">
            <div>
              <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                <span class="badge badge-primary">${escapeHtml(sum.rangeLabel)}</span>
                <span class="badge badge-success">${dayMastered}/${dayQuestions.length} câu đã thuộc</span>
              </div>
              <h2 style="margin:0; font-size:1.22rem;">${escapeHtml(sum.title)}</h2>
              <p class="page-sub">${escapeHtml(sum.headline)}</p>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <button type="button" class="btn btn-outline btn-sm tts-btn" id="sum-tts-btn" data-idle-label="🔊 Nghe tóm tắt">🔊 Nghe tóm tắt</button>
              <button type="button" class="btn btn-primary btn-sm" id="sum-open-study" data-open-day="${sum.day}" data-first-q="${firstQ}">📖 Học Ngày ${sum.day}</button>
              <button type="button" class="btn btn-outline btn-sm" id="sum-open-fc" data-fc-day="${sum.day}">🗂️ Thẻ lật</button>
              <button type="button" class="btn btn-soft btn-sm" id="sum-open-quiz" data-quiz-day="${sum.day}">⚡ Test nhanh</button>
            </div>
          </div>
        </div>

        <div class="card summary-card-hover">
          <h3 style="margin-top:0;">⚡ Bản học nhanh chắt lọc (${escapeHtml(sum.rangeLabel)})</h3>
          <ul class="summary-fast-list">
            ${(sum.fastSummary || [])
              .map(
                (item) => `
                  <li class="summary-fast-item">
                    <button type="button" class="summary-q-jump" data-jump-q="${item.q}">Câu ${item.q} ↗</button>
                    <div>${item.text}</div>
                  </li>
                `
              )
              .join("")}
          </ul>
        </div>

        <div class="summary-two-col">
          <div class="card summary-card-hover">
            <h3 style="margin-top:0;">🧠 Mẹo nhớ nhanh &amp; ⚠️ Bẫy cần tránh</h3>
            <div class="trick-list">
              ${(sum.memoryHooks || []).map((hook) => `<div class="trick-item">${hook}</div>`).join("")}
            </div>
          </div>

          <div class="card summary-card-hover">
            <h3 style="margin-top:0;">🔑 Từ khóa vàng cần nhớ</h3>
            <p class="page-sub" style="margin-bottom:10px;">Bấm vào từ khóa để mở thẳng câu hỏi gốc:</p>
            <div class="kw-chips-grid">
              ${(sum.keywords || [])
                .map(
                  (kw) => `
                    <button type="button" class="kw-chip-btn" data-jump-q="${kw.q}">
                      <span class="kw-chip-term">${escapeHtml(kw.term)} (C${kw.q})</span>
                      <span class="kw-chip-note">${escapeHtml(kw.note)}</span>
                    </button>
                  `
                )
                .join("")}
            </div>
          </div>
        </div>

        ${cmpHtml}
        ${realWorldHtml}

        <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="sum-prev-day" ${sum.day <= 1 ? "disabled" : ""}>← Tóm tắt Ngày ${sum.day - 1}</button>
          <button type="button" class="btn btn-primary btn-sm" id="sum-next-day" ${sum.day >= 10 ? "disabled" : ""}>Tóm tắt Ngày ${sum.day + 1} →</button>
        </div>
      </div>
    `;
  }

  function renderSummary() {
    const dayPillsHtml = DATA.days
      .map(
        (d) => `
          <button type="button" class="summary-pill-btn ${Number(state.summary.day) === d.day ? "active" : ""}" data-sum-day="${d.day}">
            Ngày ${d.day} (C${d.range[0]}–${d.range[d.range.length - 1]})
          </button>
        `
      )
      .join("");

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">📋 Tóm tắt học nhanh theo từng ngày</h1>
          <p class="page-sub">Chắt lọc tinh gọn toàn bộ 91 câu, mẹo nhớ nhanh, từ khóa vàng và ví dụ thực tiễn quốc tế hiện đại.</p>
        </div>
      </div>

      <div class="summary-day-pills" id="summary-day-pills">${dayPillsHtml}</div>

      <div class="sub-stage" id="summary-sub-stage">
        <div class="sub-pane is-incoming is-settled">${renderSummaryBody()}</div>
      </div>
    `;
  }

  // ==================== VIEW 5C: FAST STUDY GUIDE ====================
  function renderGuide() {
    const g = EXTRAS.studyGuide || {};
    const pomoFormatted = formatTime(state.guide.pomoSeconds);

    return `
      <div class="page-head">
        <div>
          <h1 class="page-title">🧭 Hướng dẫn học nhanh &amp; hiệu quả (Chuẩn Vấn đáp HLU)</h1>
          <p class="page-sub">Phương pháp 4 vòng khoa học, khung trả lời 3 lớp đạt điểm tối đa và bảng tra bẫy/án lệ 2023–2026.</p>
        </div>
      </div>

      <div class="card pomodoro-card summary-card-hover" style="margin-bottom:16px;">
        <div>
          <div class="badge badge-primary" style="margin-bottom:6px;">⏱️ Đồng hồ Tập trung Deep Focus</div>
          <h3 style="margin:0;">Phiên ôn tập 25 phút không xao nhãng</h3>
          <p class="page-sub">Bật hẹn giờ, tắt thông báo ngoài và hoàn thành trọn vẹn 1 ngày ôn tập.</p>
        </div>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          <div class="pomo-timer-display" id="pomo-clock">${pomoFormatted}</div>
          <button type="button" class="btn btn-primary btn-sm" id="pomo-toggle-btn">${state.guide.pomoRunning ? "⏸ Tạm dừng" : "▶ Bắt đầu"}</button>
          <button type="button" class="btn btn-outline btn-sm" id="pomo-reset-btn">↺ Đặt lại</button>
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-top:0;">1. Quy trình học 1 Ngày chỉ trong 30–45 phút</h3>
        <div class="guide-grid">
          ${(g.roadmapSteps || [])
            .map(
              (st) => `
                <div class="card guide-step-card" style="padding:14px;">
                  <span class="badge badge-primary" style="align-self:flex-start;">${escapeHtml(st.step)}</span>
                  <strong>${escapeHtml(st.title)}</strong>
                  <p class="page-sub" style="margin:0; line-height:1.5;">${escapeHtml(st.desc)}</p>
                </div>
              `
            )
            .join("")}
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-top:0;">2. Công thức trình bày Vấn đáp ăn điểm 9–10</h3>
        <div class="guide-grid">
          ${(g.oralFormula || [])
            .map(
              (f) => `
                <div class="card guide-step-card" style="padding:14px;">
                  <span class="badge badge-success" style="align-self:flex-start;">${escapeHtml(f.phase)}</span>
                  <strong>${escapeHtml(f.title)}</strong>
                  <p class="page-sub" style="margin:0; line-height:1.55;">${escapeHtml(f.tips)}</p>
                </div>
              `
            )
            .join("")}
        </div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-top:0;">3. Top 6 câu bẫy thầy cô hay hỏi xoáy khi chấm thi</h3>
        <div class="trap-grid">
          ${(g.classicTraps || [])
            .map(
              (t) => `
                <div class="trap-card">
                  <p class="trap-q">⚠️ ${escapeHtml(t.trap)}</p>
                  <p class="trap-a">✅ ${escapeHtml(t.fix)}</p>
                </div>
              `
            )
            .join("")}
        </div>
      </div>

      <div class="card">
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:12px;">
          <h3 style="margin:0;">4. Bảng tra nhanh Con số Vàng &amp; Mốc Thực tiễn 2023–2026</h3>
          <button type="button" class="btn btn-primary btn-sm" id="guide-jump-summary">📋 Mở Tóm tắt theo ngày →</button>
        </div>
        <div class="numbers-grid">
          ${(g.goldenNumbers || [])
            .map(
              (n) => `
                <div class="num-pill-card">
                  <div class="num-pill-label">${escapeHtml(n.label)}</div>
                  <div class="num-pill-val">${escapeHtml(n.value)}</div>
                </div>
              `
            )
            .join("")}
        </div>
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
              <div class="ctrl-label"><span>Tần số quét (PC 240Hz / Auto Mobile)</span></div>
              <select class="select" id="cz-hz-mode">
                <option value="auto" ${(s.hzMode || "auto") === "auto" ? "selected" : ""}>Tự động theo màn hình (Khuyên dùng)</option>
                <option value="240" ${s.hzMode === "240" ? "selected" : ""}>PC 240Hz Ultra (Chỉ áp dụng PC)</option>
                <option value="120" ${s.hzMode === "120" ? "selected" : ""}>Ưu tiên 120Hz (nếu màn hỗ trợ)</option>
                <option value="60" ${s.hzMode === "60" ? "selected" : ""}>Tiết kiệm pin 60Hz</option>
              </select>
              <div class="hz-status-pill" id="cz-hz-info-badge">
                ${escapeHtml(window.CPQT_MOTION ? window.CPQT_MOTION.getInfo().label : "Đang nhận diện màn hình...")}
              </div>
            </div>

            <div class="ctrl-field">
              <div class="ctrl-label"><span>Hoạt ảnh bầu trời &amp; sao băng</span></div>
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
    if (state.view === "summary") return renderSummary();
    if (state.view === "flashcards") return renderFlashcards();
    if (state.view === "oral") return renderOral();
    if (state.view === "quiz") return renderQuiz();
    if (state.view === "guide") return renderGuide();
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

  function handleMasteryChange(num, val, autoAdvanceList, originEl) {
    const prev = getMastery(num);
    state.progress.mastery[num] = val;
    touchDailyActivity("study", num, originEl);

    if (val === "mastered" && prev !== "mastered") {
      sfxWin();
      const st = computeStats();
      showXpToast(`+10 XP! (${st.mastered}/${st.total} · LV.${st.level})`);
      window.CPQT_MOTION?.burstConfetti(originEl);
    } else {
      sfxClick();
    }
    evaluateAchievements(originEl);

    let moved = false;
    if (val === "mastered" && Array.isArray(autoAdvanceList)) {
      const idx = autoAdvanceList.findIndex((q) => q.num === num);
      if (idx >= 0 && idx + 1 < autoAdvanceList.length) {
        CPQT_TTS.stop();
        state.study.activeNum = autoAdvanceList[idx + 1].num;
        recordLastStudied(state.study.activeNum, "study");
        state.study.answerRevealed = !state.study.recallMode;
        moved = true;
      }
    }

    saveProgress();
    return moved;
  }

  function getQuestionAudioUrl(q) {
    return q && !q.isEdited && !q.isCustom ? `./audio/q/${q.num}.mp3` : "";
  }

  function formatQuestionSpeech(q) {
    if (!q) return "";
    const parts = [`Câu ${q.num}: ${q.title}.`];
    if (Array.isArray(q.outline) && q.outline.length) {
      parts.push("Khung ý cần nhớ: " + q.outline.join(". ") + ".");
    }
    if (Array.isArray(q.keywords) && q.keywords.length) {
      parts.push("Từ khóa: " + q.keywords.join(", ") + ".");
    }
    return parts.join(" ");
  }

  function bindStudyBodyEvents() {
    document.querySelectorAll("[data-select-q]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        CPQT_TTS.stop();
        const prevNum = state.study.activeNum;
        const nextNum = Number(btn.dataset.selectQ);
        const dir = nextNum > prevNum ? "forward" : nextNum < prevNum ? "backward" : false;
        state.study.activeNum = nextNum;
        recordLastStudied(state.study.activeNum, "study");
        touchDailyActivity("study", state.study.activeNum, btn);
        evaluateAchievements(btn);
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly(dir, true);
      });
    });

    document.getElementById("study-reset-filters")?.addEventListener("click", () => {
      CPQT_TTS.stop();
      state.study.dayFilter = "all";
      state.study.statusFilter = "all";
      state.study.search = "";
      render(false);
    });

    bindReaderPaneEvents();
  }

  function bindReaderPaneEvents() {
    document.getElementById("study-tts-btn")?.addEventListener("click", (e) => {
      sfxClick();
      const q = getQuestion(state.study.activeNum);
      CPQT_TTS.toggle(`q_${state.study.activeNum}`, formatQuestionSpeech(q), e.currentTarget, { audioUrl: getQuestionAudioUrl(q) });
    });
    document.getElementById("study-edit-this")?.addEventListener("click", (e) => {
      sfxClick();
      CPQT_TTS.stop();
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
        const moved = handleMasteryChange(state.study.activeNum, btn.dataset.setMastery, list, btn);
        updateStudyReaderOnly(moved ? "forward" : false, moved);
      });
    });
    document.getElementById("study-prev-btn")?.addEventListener("click", (e) => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx > 0) {
        sfxClick();
        CPQT_TTS.stop();
        state.study.activeNum = list[idx - 1].num;
        recordLastStudied(state.study.activeNum, "study");
        touchDailyActivity("study", state.study.activeNum, e.currentTarget);
        evaluateAchievements(e.currentTarget);
        state.study.answerRevealed = !state.study.recallMode;
        saveProgress();
        updateStudyReaderOnly("backward", true);
      }
    });
    document.getElementById("study-next-btn")?.addEventListener("click", (e) => {
      const list = getFilteredStudyQuestions();
      const idx = list.findIndex((q) => q.num === state.study.activeNum);
      if (idx >= 0 && idx + 1 < list.length) {
        sfxClick();
        CPQT_TTS.stop();
        state.study.activeNum = list[idx + 1].num;
        recordLastStudied(state.study.activeNum, "study");
        touchDailyActivity("study", state.study.activeNum, e.currentTarget);
        evaluateAchievements(e.currentTarget);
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
    document.getElementById("resume-yes-btn")?.addEventListener("click", () => {
      sfxClick();
      resumeLastStudy();
    });
    document.getElementById("resume-no-btn")?.addEventListener("click", () => {
      sfxClick();
      state.session.resumePromptDismissed = true;
      const card = document.getElementById("resume-prompt-card");
      const dur = Number(state.progress.settings.animDur) || 0;
      if (card && dur > 0) {
        card.classList.add("is-dismissing");
        setTimeout(() => { if (card.isConnected) card.remove(); }, Math.round(dur * 0.65));
      } else {
        card?.remove();
      }
    });
    document.getElementById("hero-continue-btn")?.addEventListener("click", () => {
      sfxClick();
      resumeLastStudy();
    });
    document.getElementById("hero-summary-btn")?.addEventListener("click", () => { sfxClick(); setView("summary"); });
    document.getElementById("hero-guide-btn")?.addEventListener("click", () => { sfxClick(); setView("guide"); });
    document.getElementById("hero-oral-btn")?.addEventListener("click", () => { sfxClick(); setView("oral"); });
    document.getElementById("hero-custom-btn")?.addEventListener("click", () => { sfxClick(); setView("customize"); });

    document.querySelectorAll("[data-review-study]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        const num = Number(btn.dataset.reviewStudy);
        const q = getQuestion(num);
        if (q) setView("study", { dayFilter: q.day, activeNum: q.num, scrollToReader: true });
      });
    });
    document.querySelectorAll("[data-review-fc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        const num = Number(btn.dataset.reviewFc);
        const q = getQuestion(num);
        if (q) {
          state.flashcards.dayFilter = String(q.day);
          state.flashcards.modeFilter = "all";
          state.flashcards.order = DATA.questions.map((x) => x.num);
          const cards = getFilteredFlashcards();
          const idx = cards.findIndex((x) => x.num === num);
          state.flashcards.index = idx >= 0 ? idx : 0;
          state.flashcards.flipped = false;
          setView("flashcards");
        }
      });
    });

    document.querySelectorAll("[data-summary-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView("summary", { summaryDay: btn.dataset.summaryDay });
      });
    });

    const bindSummaryJumpEvents = () => {
      document.getElementById("sum-tts-btn")?.addEventListener("click", (e) => {
        sfxClick();
        const dayNum = Number(state.summary.day) || 1;
        const sum = (EXTRAS.daySummaries || []).find((x) => x.day === dayNum);
        if (!sum) return;
        const text = [
          `${sum.title}. ${sum.headline}.`,
          (sum.fastSummary || []).map((it) => `Câu ${it.q}: ${it.text}`).join(" "),
          sum.memoryHooks?.length ? `Mẹo ghi nhớ: ${sum.memoryHooks.join(". ")}` : ""
        ].join(" ");
        CPQT_TTS.toggle(`sum_${dayNum}`, text, e.currentTarget, { audioUrl: `./audio/s/${dayNum}.mp3` });
      });
      document.querySelectorAll("[data-jump-q]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxClick();
          const num = Number(btn.dataset.jumpQ);
          const q = getQuestion(num);
          if (q) setView("study", { dayFilter: q.day, activeNum: q.num, scrollToReader: true });
        });
      });
      document.querySelectorAll("#summary-sub-stage [data-open-day]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxClick();
          setView("study", { dayFilter: btn.dataset.openDay, activeNum: btn.dataset.firstQ });
        });
      });
      document.querySelectorAll("#summary-sub-stage [data-fc-day]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxClick();
          state.flashcards.dayFilter = btn.dataset.fcDay;
          state.flashcards.index = 0;
          state.flashcards.flipped = false;
          setView("flashcards");
        });
      });
      document.querySelectorAll("#summary-sub-stage [data-quiz-day]").forEach((btn) => {
        btn.addEventListener("click", () => {
          sfxClick();
          setView("quiz", { quizDay: btn.dataset.quizDay });
        });
      });
      document.getElementById("sum-prev-day")?.addEventListener("click", () => switchSummaryDay(Number(state.summary.day) - 1, "backward"));
      document.getElementById("sum-next-day")?.addEventListener("click", () => switchSummaryDay(Number(state.summary.day) + 1, "forward"));
    };

    const switchSummaryDay = (nextDay, dir) => {
      const clamped = Math.max(1, Math.min(10, Number(nextDay) || 1));
      if (clamped === Number(state.summary.day)) return;
      sfxClick();
      CPQT_TTS.stop();
      const autoDir = dir || (clamped > Number(state.summary.day) ? "forward" : "backward");
      state.summary.day = clamped;
      document.querySelectorAll("#summary-day-pills .summary-pill-btn").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.sumDay) === clamped);
      });
      const st = document.getElementById("summary-sub-stage");
      if (st) runCanvaSlide(st, "sub-pane", renderSummaryBody(), autoDir, bindSummaryJumpEvents);
    };

    if (state.view === "summary") {
      bindSummaryJumpEvents();
      document.querySelectorAll("#summary-day-pills .summary-pill-btn").forEach((btn) => {
        btn.addEventListener("click", () => switchSummaryDay(Number(btn.dataset.sumDay)));
      });
    }

    if (state.view === "guide") {
      document.getElementById("guide-jump-summary")?.addEventListener("click", () => {
        sfxClick();
        setView("summary");
      });
      document.getElementById("pomo-toggle-btn")?.addEventListener("click", () => {
        sfxClick();
        if (state.guide.pomoRunning) {
          clearInterval(state.guide.pomoTimerId);
          state.guide.pomoTimerId = null;
          state.guide.pomoRunning = false;
        } else {
          state.guide.pomoRunning = true;
          state.guide.pomoTimerId = setInterval(() => {
            state.guide.pomoSeconds = Math.max(0, state.guide.pomoSeconds - 1);
            const clock = document.getElementById("pomo-clock");
            if (clock) clock.textContent = formatTime(state.guide.pomoSeconds);
            if (state.guide.pomoSeconds === 0) {
              clearInterval(state.guide.pomoTimerId);
              state.guide.pomoTimerId = null;
              state.guide.pomoRunning = false;
              const btn = document.getElementById("pomo-toggle-btn");
              if (btn) btn.textContent = "▶ Bắt đầu";
              sfxWin();
              showXpToast("🎉 Hoàn thành phiên tập trung 25 phút!");
              window.CPQT_MOTION?.burstConfetti(clock || btn);
            }
          }, 1000);
        }
        const btn = document.getElementById("pomo-toggle-btn");
        if (btn) btn.textContent = state.guide.pomoRunning ? "⏸ Tạm dừng" : "▶ Bắt đầu";
      });
      document.getElementById("pomo-reset-btn")?.addEventListener("click", () => {
        sfxClick();
        clearInterval(state.guide.pomoTimerId);
        state.guide.pomoTimerId = null;
        state.guide.pomoRunning = false;
        state.guide.pomoSeconds = 25 * 60;
        const clock = document.getElementById("pomo-clock");
        if (clock) clock.textContent = formatTime(state.guide.pomoSeconds);
        const btn = document.getElementById("pomo-toggle-btn");
        if (btn) btn.textContent = "▶ Bắt đầu";
      });
    }

    document.querySelectorAll(".days-grid [data-open-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView("study", { dayFilter: btn.dataset.openDay, activeNum: btn.dataset.firstQ });
      });
    });
    document.querySelectorAll(".days-grid [data-fc-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        state.flashcards.dayFilter = btn.dataset.fcDay;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        setView("flashcards");
      });
    });
    document.querySelectorAll(".days-grid [data-quiz-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sfxClick();
        setView("quiz", { quizDay: btn.dataset.quizDay });
      });
    });

    // Study
    if (state.view === "study") {
      bindStudyBodyEvents();
      const qSidebar = document.querySelector(".q-sidebar");
      const activeNavQ = qSidebar?.querySelector(".q-nav-item.active");
      if (qSidebar && activeNavQ) {
        qSidebar.scrollTop = Math.max(0, activeNavQ.offsetTop - Math.floor(qSidebar.clientHeight / 2));
      }
      document.getElementById("study-day-filter")?.addEventListener("change", (e) => {
        state.study.dayFilter = e.target.value;
        const first = getFilteredStudyQuestions()[0];
        if (first) {
          state.study.activeNum = first.num;
          recordLastStudied(first.num, "study");
          saveProgress();
        }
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
          CPQT_TTS.stop();
          state.flashcards.dayFilter = "all";
          state.flashcards.modeFilter = "all";
          state.flashcards.index = 0;
          slideFcSub("forward");
        });

        document.getElementById("fc-tts-btn")?.addEventListener("click", (e) => {
          e.stopPropagation();
          sfxClick();
          const curr = getFilteredFlashcards()[state.flashcards.index];
          if (!curr) return;
          CPQT_TTS.toggle(`fc_${curr.num}`, formatQuestionSpeech(curr), e.currentTarget, { audioUrl: getQuestionAudioUrl(curr) });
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
            if (swiped || e.target.closest("#fc-open-full, #fc-tts-btn")) return;
            sfxFlip();
            state.flashcards.flipped = !state.flashcards.flipped;
            fcCardEl.classList.toggle("flipped", state.flashcards.flipped);
            const curr = getFilteredFlashcards()[state.flashcards.index];
            if (curr) {
              recordLastStudied(curr.num, "flashcards");
              touchDailyActivity("study", curr.num, fcCardEl);
              evaluateAchievements(fcCardEl);
              saveProgress();
              updateHud();
            }
          });
        }

        document.getElementById("fc-open-full")?.addEventListener("click", (e) => {
          e.stopPropagation();
          CPQT_TTS.stop();
          const num = Number(e.currentTarget.dataset.fcQ);
          const q = getQuestion(num);
          setView("study", { dayFilter: q?.day || "all", activeNum: num });
        });
        document.getElementById("fc-prev-btn")?.addEventListener("click", (e) => {
          if (state.flashcards.index > 0) {
            sfxClick();
            CPQT_TTS.stop();
            state.flashcards.index -= 1;
            state.flashcards.flipped = false;
            const curr = getFilteredFlashcards()[state.flashcards.index];
            if (curr) {
              recordLastStudied(curr.num, "flashcards");
              touchDailyActivity("study", curr.num, e.currentTarget);
              evaluateAchievements(e.currentTarget);
              saveProgress();
            }
            slideFcSub("backward");
          }
        });
        document.getElementById("fc-next-btn")?.addEventListener("click", (e) => {
          const cards = getFilteredFlashcards();
          if (state.flashcards.index < cards.length - 1) {
            sfxClick();
            CPQT_TTS.stop();
            state.flashcards.index += 1;
            state.flashcards.flipped = false;
            const curr = cards[state.flashcards.index];
            if (curr) {
              recordLastStudied(curr.num, "flashcards");
              touchDailyActivity("study", curr.num, e.currentTarget);
              evaluateAchievements(e.currentTarget);
              saveProgress();
            }
            slideFcSub("forward");
          }
        });
        document.getElementById("fc-master-btn")?.addEventListener("click", (e) => {
          const cards = getFilteredFlashcards();
          const curr = cards[state.flashcards.index];
          if (!curr) return;
          CPQT_TTS.stop();
          handleMasteryChange(curr.num, "mastered", null, e.currentTarget);
          if (state.flashcards.index < cards.length - 1) state.flashcards.index += 1;
          state.flashcards.flipped = false;
          const nextCard = cards[state.flashcards.index];
          if (nextCard) {
            recordLastStudied(nextCard.num, "flashcards");
            saveProgress();
          }
          slideFcSub("forward");
        });
        document.getElementById("fc-vague-btn")?.addEventListener("click", (e) => {
          const cards = getFilteredFlashcards();
          const curr = cards[state.flashcards.index];
          if (!curr) return;
          CPQT_TTS.stop();
          handleMasteryChange(curr.num, "vague", null, e.currentTarget);
          if (state.flashcards.index < cards.length - 1) state.flashcards.index += 1;
          state.flashcards.flipped = false;
          const nextCard = cards[state.flashcards.index];
          if (nextCard) {
            recordLastStudied(nextCard.num, "flashcards");
            saveProgress();
          }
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
        CPQT_TTS.stop();
        state.flashcards.dayFilter = e.target.value;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        slideFcSub("forward");
      });
      document.getElementById("fc-mode-filter")?.addEventListener("change", (e) => {
        CPQT_TTS.stop();
        state.flashcards.modeFilter = e.target.value;
        state.flashcards.index = 0;
        state.flashcards.flipped = false;
        slideFcSub("forward");
      });
      document.getElementById("fc-shuffle-btn")?.addEventListener("click", () => {
        sfxClick();
        CPQT_TTS.stop();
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
          handleMasteryChange(Number(btn.dataset.qnum), btn.dataset.oralRate, null, btn);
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

    // Quiz & Speed Blitz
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
            touchDailyActivity("quiz", item.id, btn);
            evaluateAchievements(btn);
            saveProgress();
            updateHud();
            slideQzSub(false);
          });
        });
        document.getElementById("qz-next-btn")?.addEventListener("click", (e) => {
          sfxClick();
          state.quiz.index += 1;
          state.quiz.selected = null;
          state.quiz.revealed = false;
          const finished = state.quiz.index >= state.quiz.questions.length;
          slideQzSub("forward");
          if (finished && state.quiz.answeredCount > 0 && (state.quiz.correctCount / state.quiz.answeredCount) >= 0.8) {
            sfxWin();
            window.CPQT_MOTION?.burstConfetti(document.getElementById("qz-sub-stage") || e.currentTarget);
          }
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

        document.getElementById("blitz-start-btn")?.addEventListener("click", () => {
          sfxClick();
          startBlitz();
          slideQzSub("forward");
        });
        document.getElementById("blitz-restart-btn")?.addEventListener("click", () => {
          sfxClick();
          startBlitz();
          slideQzSub("forward");
        });
        document.getElementById("blitz-stop-btn")?.addEventListener("click", (e) => {
          sfxClick();
          finishBlitz(e.currentTarget);
        });
        document.querySelectorAll("[data-blitz-opt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const b = state.quiz.blitz;
            if (b.status !== "playing") return;
            const item = b.questions[b.index];
            if (!item) return;
            const idx = Number(btn.dataset.blitzOpt);
            const ok = idx === item.ans;
            b.answeredCount += 1;
            if (ok) {
              b.combo += 1;
              b.maxCombo = Math.max(b.maxCombo, b.combo);
              const mult = getBlitzMultiplier(b.combo);
              const pts = 10 * mult;
              b.score += pts;
              b.correctCount += 1;
              b.lastFlash = { ok: true, pts, mult, answerText: "" };
              sfxWin();
            } else {
              b.combo = 0;
              b.wrongItems.push({ item, selected: idx });
              b.lastFlash = { ok: false, pts: 0, mult: 1, answerText: item.opts[item.ans] || "" };
              sfxWrong();
            }
            state.progress.quizAnswers[item.id] = { selected: idx, correct: ok };
            touchDailyActivity("quiz", item.id, btn);
            evaluateAchievements(btn);
            saveProgress();
            updateHud();
            b.index += 1;
            slideQzSub(false);
          });
        });
      };
      state.quiz.rebindSubFn = bindQzSubEvents;

      const slideQzSub = (dir) => {
        const st = document.getElementById("qz-sub-stage");
        if (!st) { render(false); return; }
        runCanvaSlide(st, "sub-pane", renderQuizBody(), dir, bindQzSubEvents);
      };

      bindQzSubEvents();
      document.getElementById("qz-tab-normal")?.addEventListener("click", () => {
        if (state.quiz.tab === "normal") return;
        sfxClick();
        stopBlitzTimer();
        state.quiz.tab = "normal";
        render(false);
      });
      document.getElementById("qz-tab-blitz")?.addEventListener("click", () => {
        if (state.quiz.tab === "blitz") return;
        sfxClick();
        resetBlitz(false);
        state.quiz.tab = "blitz";
        render(false);
      });
      document.getElementById("qz-day-filter")?.addEventListener("change", (e) => {
        state.quiz.dayFilter = e.target.value;
        if (state.quiz.tab === "blitz") {
          resetBlitz(false);
          slideQzSub("forward");
        } else {
          buildQuiz();
          slideQzSub("forward");
        }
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
        document.getElementById("cz-hz-mode")?.addEventListener("change", (e) => {
          state.progress.settings.hzMode = e.target.value;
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
              state.progress = mergeLoadedProgress(parsed);
              rebuildMergedData();
              state.flashcards.order = DATA.questions.map((q) => q.num);
              {
                const restoredQ = getQuestion(state.progress.lastQuestionNum);
                if (restoredQ) {
                  state.study.activeNum = restoredQ.num;
                  state.study.dayFilter = String(restoredQ.day);
                }
                state.session.resumePromptEligible = hasSavedStudyProgress();
                state.session.resumePromptDismissed = false;
              }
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
    CPQT_TTS.initVoices();

    if (window.CPQT_MOTION) {
      window.CPQT_MOTION.init();
      window.addEventListener("cpqt-hz-updated", (e) => {
        const badge = document.getElementById("cz-hz-info-badge");
        if (badge && e.detail?.label) badge.textContent = e.detail.label;
      });
    }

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
    document.getElementById("mobile-summary-btn")?.addEventListener("click", () => { sfxClick(); setView("summary"); });
    document.getElementById("mobile-guide-btn")?.addEventListener("click", () => { sfxClick(); setView("guide"); });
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
        CPQT_TTS.stop();
        stopBlitzTimer();
        const keepSettings = state.progress.settings;
        const keepCustomQ = state.progress.customQuestions;
        const keepExtraQ = state.progress.extraQuestions;
        const keepCustomQz = state.progress.customQuiz;
        state.progress = defaultProgress();
        state.progress.settings = keepSettings;
        state.progress.customQuestions = keepCustomQ;
        state.progress.extraQuestions = keepExtraQ;
        state.progress.customQuiz = keepCustomQz;
        state.study.dayFilter = "1";
        state.study.activeNum = 1;
        state.session.resumePromptEligible = false;
        state.session.resumePromptDismissed = false;
        resetBlitz(false);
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
        const cardEl = document.getElementById("fc-card-el");
        cardEl?.classList.toggle("flipped", state.flashcards.flipped);
        const curr = getFilteredFlashcards()[state.flashcards.index];
        if (curr) {
          recordLastStudied(curr.num, "flashcards");
          touchDailyActivity("study", curr.num, cardEl);
          evaluateAchievements(cardEl);
          saveProgress();
          updateHud();
        }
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
