(function () {
  "use strict";

  const STD_RATES = [60, 90, 120, 144, 165, 240];

  const state = {
    detectedHz: 60,
    effectiveHz: 60,
    deviceType: "desktop",
    hzMode: "auto", // auto | 60 | 120 | 240
    animDur: 420,
    hasMeasured: false
  };

  let tiltInitialized = false;
  let pointerX = 0.5;
  let pointerY = 0.5;

  // Map of active 3D spring elements on Desktop High-Hz
  const springTargets = new WeakMap();
  const activeSpringEls = new Set();
  let springRafId = 0;
  let springLastTs = 0;

  // Sky parallax spring (Desktop High-Hz)
  const skySpring = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0 };

  // Liquid pill physics springs (runs across native 240Hz PC & adaptive 60-120Hz Mobile)
  const pillSprings = new WeakMap();
  const activePills = new Set();
  let pillRafId = 0;
  let pillLastTs = 0;

  // 240Hz Pixel Confetti engine (Desktop High-Hz)
  const CONFETTI_COLORS = ["#ffd166", "#ff843b", "#75f04d", "#38bdf8", "#f472b6", "#ffffff"];
  const confettiParticles = [];
  let confettiRafId = 0;
  let confettiLastTs = 0;
  let confettiCanvas = null;
  let confettiCtx = null;

  function snapHz(rawHz) {
    if (!Number.isFinite(rawHz) || rawHz <= 0) return 60;
    if (rawHz >= 205) return 240;
    if (rawHz >= 153) return 165;
    if (rawHz >= 131) return 144;
    if (rawHz >= 104) return 120;
    if (rawHz >= 77) return 90;
    return 60;
  }

  function classifyDevice() {
    const finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const wideViewport = window.innerWidth > 820;
    return finePointer && wideViewport ? "desktop" : "mobile";
  }

  function resolvePolicy() {
    state.deviceType = classifyDevice();
    const detected = state.detectedHz || 60;

    if (state.deviceType === "mobile") {
      state.effectiveHz = Math.min(120, detected);
      if (state.hzMode === "60") state.effectiveHz = 60;
      else if (state.hzMode === "120") state.effectiveHz = Math.min(120, detected >= 100 ? 120 : detected);
    } else {
      if (state.hzMode === "auto") {
        state.effectiveHz = detected;
      } else {
        const manual = Number(state.hzMode);
        state.effectiveHz = STD_RATES.includes(manual) ? manual : detected;
      }
    }

    const root = document.documentElement;
    root.setAttribute("data-device", state.deviceType);
    root.setAttribute("data-hz-tier", String(state.effectiveHz));

    const desktopUltra = state.deviceType === "desktop" && state.effectiveHz >= 120 && state.animDur > 0;
    root.classList.toggle("desktop-high-hz", desktopUltra);

    if (window.CPQT_PIXEL_BG) {
      window.CPQT_PIXEL_BG.update({
        maxFps: state.effectiveHz,
        highRefreshFx: desktopUltra
      });
    }

    if (!desktopUltra) {
      resetAllTilts();
    }
  }

  function detectDisplayHz() {
    if (typeof requestAnimationFrame !== "function" || typeof performance === "undefined") {
      state.hasMeasured = true;
      resolvePolicy();
      return;
    }

    const deltas = [];
    let prevTs = 0;
    let count = 0;

    function sample(ts) {
      if (prevTs > 0) {
        const dt = ts - prevTs;
        if (dt >= 2.0 && dt <= 40.0) deltas.push(dt);
      }
      prevTs = ts;
      count += 1;

      if (count < 20) {
        requestAnimationFrame(sample);
        return;
      }

      if (deltas.length >= 5) {
        const sorted = deltas.slice().sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        state.detectedHz = snapHz(1000 / median);
      } else {
        state.detectedHz = 60;
      }
      state.hasMeasured = true;
      resolvePolicy();
      window.dispatchEvent(new CustomEvent("cpqt-hz-updated", { detail: getInfo() }));
    }

    requestAnimationFrame(sample);
  }

  // ==================== 240Hz 3D CARD TILT & SPECULAR SHEEN ====================
  function getTargetState(el) {
    let s = springTargets.get(el);
    if (!s) {
      s = { rx: 0, ry: 0, trx: 0, try: 0, vrx: 0, vry: 0, gx: 50, gy: 50, active: false };
      springTargets.set(el, s);
    }
    return s;
  }

  function ensureSpringLoop() {
    if (!springRafId) {
      springLastTs = 0;
      springRafId = requestAnimationFrame(stepSprings);
    }
  }

  function resetAllTilts() {
    activeSpringEls.forEach((el) => {
      el.style.removeProperty("--tilt-rx");
      el.style.removeProperty("--tilt-ry");
      el.style.removeProperty("--gx");
      el.style.removeProperty("--gy");
      el.classList.remove("is-tilting");
    });
    activeSpringEls.clear();
    const sky = document.getElementById("pixel-sky-canvas");
    if (sky) sky.style.transform = "";
  }

  function stepSprings(ts) {
    if (document.hidden || state.animDur === 0 || state.deviceType !== "desktop" || state.effectiveHz < 120) {
      springRafId = 0;
      return;
    }

    const dt = springLastTs ? Math.min(0.032, (ts - springLastTs) / 1000) : 1 / Math.max(60, state.effectiveHz);
    springLastTs = ts;

    const stiffness = 260;
    const damping = 26;
    let keepRunning = false;

    const skyCanvas = document.getElementById("pixel-sky-canvas");
    if (skyCanvas) {
      const ax = (skySpring.tx - skySpring.x) * 48 - skySpring.vx * 11;
      const ay = (skySpring.ty - skySpring.y) * 48 - skySpring.vy * 11;
      skySpring.vx += ax * dt;
      skySpring.vy += ay * dt;
      skySpring.x += skySpring.vx * dt;
      skySpring.y += skySpring.vy * dt;
      skyCanvas.style.transform = `translate3d(${skySpring.x.toFixed(2)}px, ${skySpring.y.toFixed(2)}px, 0) scale(1.03)`;
      if (Math.abs(skySpring.vx) > 0.04 || Math.abs(skySpring.vy) > 0.04 || Math.abs(skySpring.tx - skySpring.x) > 0.04) {
        keepRunning = true;
      }
    }

    activeSpringEls.forEach((el) => {
      if (!el.isConnected) {
        activeSpringEls.delete(el);
        return;
      }
      const s = springTargets.get(el);
      if (!s) {
        activeSpringEls.delete(el);
        return;
      }

      const arx = (s.trx - s.rx) * stiffness - s.vrx * damping;
      const ary = (s.try - s.ry) * stiffness - s.vry * damping;
      s.vrx += arx * dt;
      s.vry += ary * dt;
      s.rx += s.vrx * dt;
      s.ry += s.vry * dt;

      el.style.setProperty("--tilt-rx", `${s.rx.toFixed(3)}deg`);
      el.style.setProperty("--tilt-ry", `${s.ry.toFixed(3)}deg`);
      el.style.setProperty("--gx", `${s.gx.toFixed(1)}%`);
      el.style.setProperty("--gy", `${s.gy.toFixed(1)}%`);

      const settled =
        !s.active &&
        Math.abs(s.rx) < 0.015 &&
        Math.abs(s.ry) < 0.015 &&
        Math.abs(s.vrx) < 0.04 &&
        Math.abs(s.vry) < 0.04;

      if (settled) {
        el.style.removeProperty("--tilt-rx");
        el.style.removeProperty("--tilt-ry");
        el.classList.remove("is-tilting");
        activeSpringEls.delete(el);
      } else {
        keepRunning = true;
      }
    });

    if (keepRunning) {
      springRafId = requestAnimationFrame(stepSprings);
    } else {
      springRafId = 0;
    }
  }

  function setupDesktopTiltHandlers() {
    if (tiltInitialized) return;
    tiltInitialized = true;

    const TILT_SELECTOR = ".fc-stage, .day-card, .resume-prompt-card, .summary-card-hover, .guide-step-card, .kpi-card";
    let currentEl = null;

    document.addEventListener("pointermove", (e) => {
      if (state.deviceType !== "desktop" || state.effectiveHz < 120 || state.animDur === 0) return;
      if (e.pointerType !== "mouse") return;

      pointerX = e.clientX / Math.max(1, window.innerWidth);
      pointerY = e.clientY / Math.max(1, window.innerHeight);
      skySpring.tx = (0.5 - pointerX) * 14;
      skySpring.ty = (0.5 - pointerY) * 10;

      const hit = e.target?.closest?.(TILT_SELECTOR) || null;
      if (currentEl && currentEl !== hit) {
        const prev = getTargetState(currentEl);
        prev.trx = 0;
        prev.try = 0;
        prev.active = false;
      }
      currentEl = hit;

      if (hit) {
        const rect = hit.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = Math.max(-0.5, Math.min(0.5, (e.clientX - rect.left) / rect.width - 0.5));
          const ny = Math.max(-0.5, Math.min(0.5, (e.clientY - rect.top) / rect.height - 0.5));
          const s = getTargetState(hit);
          const isFc = hit.classList.contains("fc-stage");
          s.trx = -ny * (isFc ? 7.2 : 4.2);
          s.try = nx * (isFc ? 8.6 : 5.0);
          s.gx = (nx + 0.5) * 100;
          s.gy = (ny + 0.5) * 100;
          s.active = true;
          hit.classList.add("is-tilting");
          activeSpringEls.add(hit);
        }
      }
      ensureSpringLoop();
    }, { passive: true });

    document.addEventListener("pointerleave", () => {
      if (currentEl) {
        const s = getTargetState(currentEl);
        s.trx = 0;
        s.try = 0;
        s.active = false;
        currentEl = null;
      }
      skySpring.tx = 0;
      skySpring.ty = 0;
      ensureSpringLoop();
    });
  }

  // ==================== REAL SPRING PHYSICS FOR LIQUID GLASS PILLS ====================
  function applyPillRect(el, p) {
    el.style.transform = `translate3d(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px, 0)`;
    if (p.trackW) el.style.width = `${p.w.toFixed(2)}px`;
    if (p.trackH) el.style.height = `${p.h.toFixed(2)}px`;
  }

  function stepPillSprings(ts) {
    if (document.hidden || state.animDur === 0) {
      activePills.forEach((el) => {
        const p = pillSprings.get(el);
        if (p) {
          p.x = p.tx; p.y = p.ty; p.w = p.tw; p.h = p.th;
          p.vx = 0; p.vy = 0; p.vw = 0; p.vh = 0;
          applyPillRect(el, p);
        }
        el.classList.remove("is-gliding");
        el.style.transition = "";
      });
      activePills.clear();
      pillRafId = 0;
      return;
    }

    const dt = pillLastTs ? Math.min(0.032, (ts - pillLastTs) / 1000) : 1 / Math.max(60, state.effectiveHz);
    pillLastTs = ts;

    // Speed scales gently with animDur setting (550 slow, 420 standard, 280 fast)
    const speedFactor = state.animDur >= 500 ? 0.72 : state.animDur <= 300 ? 1.38 : 1.0;
    const k = 280 * speedFactor;
    const c = 28 * Math.sqrt(speedFactor);

    activePills.forEach((el) => {
      if (!el.isConnected) {
        activePills.delete(el);
        return;
      }
      const p = pillSprings.get(el);
      if (!p) {
        activePills.delete(el);
        return;
      }

      const ax = (p.tx - p.x) * k - p.vx * c;
      const ay = (p.ty - p.y) * k - p.vy * c;
      const aw = (p.tw - p.w) * k - p.vw * c;
      const ah = (p.th - p.h) * k - p.vh * c;

      p.vx += ax * dt; p.vy += ay * dt; p.vw += aw * dt; p.vh += ah * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.w += p.vw * dt; p.h += p.vh * dt;

      applyPillRect(el, p);

      const speedSq = p.vx * p.vx + p.vy * p.vy;
      el.classList.toggle("is-gliding", speedSq > 1400);

      const dist =
        Math.abs(p.tx - p.x) + Math.abs(p.ty - p.y) +
        (p.trackW ? Math.abs(p.tw - p.w) : 0) +
        (p.trackH ? Math.abs(p.th - p.h) : 0);
      const vel = Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.vw) + Math.abs(p.vh);

      if (dist < 0.35 && vel < 2.0) {
        p.x = p.tx; p.y = p.ty; p.w = p.tw; p.h = p.th;
        p.vx = 0; p.vy = 0; p.vw = 0; p.vh = 0;
        applyPillRect(el, p);
        el.classList.remove("is-gliding");
        el.style.transition = "";
        activePills.delete(el);
      }
    });

    if (activePills.size > 0) {
      pillRafId = requestAnimationFrame(stepPillSprings);
    } else {
      pillRafId = 0;
    }
  }

  function springMovePill(el, target, animate) {
    if (!el || !target) return;
    const tx = Number(target.x) || 0;
    const ty = Number(target.y) || 0;
    const trackW = target.w !== undefined;
    const trackH = target.h !== undefined;
    const tw = trackW ? Number(target.w) || 0 : 0;
    const th = trackH ? Number(target.h) || 0 : 0;

    let p = pillSprings.get(el);
    if (!p || !animate || state.animDur === 0) {
      p = {
        x: tx, y: ty, w: tw, h: th,
        tx, ty, tw, th,
        vx: 0, vy: 0, vw: 0, vh: 0,
        trackW, trackH
      };
      pillSprings.set(el, p);
      el.style.transition = "none";
      applyPillRect(el, p);
      el.classList.remove("is-gliding");
      activePills.delete(el);
      void el.offsetWidth;
      el.style.transition = "";
      return;
    }

    p.tx = tx;
    p.ty = ty;
    p.trackW = trackW;
    p.trackH = trackH;
    p.tw = tw;
    p.th = th;
    el.style.transition = "none";
    activePills.add(el);
    if (!pillRafId) {
      pillLastTs = 0;
      pillRafId = requestAnimationFrame(stepPillSprings);
    }
  }

  // ==================== 240Hz RETRO PIXEL CONFETTI (DESKTOP HIGH-HZ) ====================
  function ensureConfettiCanvas() {
    if (!confettiCanvas) confettiCanvas = document.getElementById("confetti-240hz-canvas");
    if (!confettiCanvas) return false;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (confettiCanvas.width !== w || confettiCanvas.height !== h || !confettiCtx) {
      confettiCanvas.width = w;
      confettiCanvas.height = h;
      confettiCtx = confettiCanvas.getContext("2d");
    }
    return Boolean(confettiCtx);
  }

  function stepConfetti(ts) {
    if (!ensureConfettiCanvas() || confettiParticles.length === 0) {
      if (confettiCanvas) confettiCanvas.style.display = "none";
      confettiRafId = 0;
      return;
    }

    const dt = confettiLastTs ? Math.min(0.032, (ts - confettiLastTs) / 1000) : 1 / 240;
    confettiLastTs = ts;

    confettiCtx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);

    for (let i = confettiParticles.length - 1; i >= 0; i--) {
      const p = confettiParticles[i];
      p.life += dt;
      p.vy += 760 * dt;
      p.vx *= Math.pow(0.28, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      if (p.life >= p.maxLife || p.y > confettiCanvas.height + 24) {
        confettiParticles.splice(i, 1);
        continue;
      }

      const alpha = p.life > p.maxLife * 0.72
        ? Math.max(0, 1 - (p.life - p.maxLife * 0.72) / (p.maxLife * 0.28))
        : 1;

      confettiCtx.save();
      confettiCtx.globalAlpha = alpha;
      confettiCtx.translate(p.x, p.y);
      confettiCtx.rotate(p.rot);
      confettiCtx.fillStyle = p.color;
      const s = p.size;
      confettiCtx.fillRect(-s * 0.5, -s * 0.5, s, s);
      confettiCtx.restore();
    }

    if (confettiParticles.length > 0) {
      confettiRafId = requestAnimationFrame(stepConfetti);
    } else {
      confettiCanvas.style.display = "none";
      confettiRafId = 0;
    }
  }

  function burstConfetti(originEl) {
    // Strictly active on Desktop High-Hz (240Hz / >=120Hz PC with animations enabled)
    if (state.deviceType !== "desktop" || state.effectiveHz < 120 || state.animDur === 0) return;
    if (!ensureConfettiCanvas()) return;

    let ox = window.innerWidth * 0.55;
    let oy = window.innerHeight * 0.35;
    if (originEl && typeof originEl.getBoundingClientRect === "function") {
      const r = originEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        ox = r.left + r.width / 2;
        oy = r.top + r.height / 2;
      }
    }

    confettiCanvas.style.display = "block";
    const count = 44;
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.15;
      const speed = 220 + Math.random() * 440;
      confettiParticles.push({
        x: ox + (Math.random() - 0.5) * 16,
        y: oy + (Math.random() - 0.5) * 10,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 90,
        size: 5 + Math.floor(Math.random() * 5),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 0,
        maxLife: 1.05 + Math.random() * 0.55
      });
    }

    if (!confettiRafId) {
      confettiLastTs = 0;
      confettiRafId = requestAnimationFrame(stepConfetti);
    }
  }

  function updateSettings(opts) {
    if (!opts) return;
    if (typeof opts.hzMode === "string") state.hzMode = opts.hzMode;
    if (typeof opts.animDur === "number") state.animDur = opts.animDur;
    resolvePolicy();
    window.dispatchEvent(new CustomEvent("cpqt-hz-updated", { detail: getInfo() }));
  }

  function getInfo() {
    const devLabel = state.deviceType === "desktop" ? "🖥️ Máy tính" : "📱 Điện thoại";
    const modeLabel =
      state.deviceType === "desktop"
        ? `Đang chạy ${state.effectiveHz}Hz (Đo màn hình: ${state.detectedHz}Hz)`
        : `Tự thích ứng ${state.effectiveHz}Hz theo màn hình máy`;
    return {
      deviceType: state.deviceType,
      detectedHz: state.detectedHz,
      effectiveHz: state.effectiveHz,
      hzMode: state.hzMode,
      highRefreshFx: state.deviceType === "desktop" && state.effectiveHz >= 120 && state.animDur > 0,
      hasMeasured: state.hasMeasured,
      label: `${devLabel} · ${modeLabel}`
    };
  }

  function init() {
    setupDesktopTiltHandlers();
    detectDisplayHz();
    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resolvePolicy, 120);
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        detectDisplayHz();
      }
    });
  }

  window.CPQT_MOTION = {
    init,
    updateSettings,
    springMovePill,
    burstConfetti,
    getInfo
  };
})();
