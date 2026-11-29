(function () {
  "use strict";

  // Renders an authentic 320x180 pixelated twilight landscape upscaled with
  // image-rendering: pixelated for ultra-crisp retro pixel art at locked 60fps.
  const W = 320;
  const H = 180;

  const PALETTES = {
    sunset: {
      sky: ["#1d093d", "#3f116b", "#6f157d", "#b5217c", "#e85474", "#ff843b", "#ff535f"],
      star: "#fff5f9",
      cloudLight: "#ffe9f0",
      cloudMid: "#e3b3d3",
      cloudShade: "#9d6ea8",
      hillFar: "#3c145e",
      treeDark: "#124234",
      treeMid: "#1e7a41",
      treeLight: "#5fd946",
      grassTop: "#75f04d",
      grassMid: "#39b53b",
      dirtTop: "#5c2814",
      dirtMid: "#471c0e",
      dirtSpot: "#73341b"
    },
    midnight: {
      sky: ["#070b1e", "#0f1738", "#1a2454", "#283570", "#3a4a8f", "#4e62ad", "#394885"],
      star: "#e0f2fe",
      cloudLight: "#cbd5f5",
      cloudMid: "#8999cf",
      cloudShade: "#4b5a91",
      hillFar: "#141c3d",
      treeDark: "#0b2430",
      treeMid: "#13424e",
      treeLight: "#287c7d",
      grassTop: "#34d399",
      grassMid: "#15805d",
      dirtTop: "#271b2e",
      dirtMid: "#1a1121",
      dirtSpot: "#3a2745"
    },
    daybreak: {
      sky: ["#4c3b85", "#7654a8", "#a96ab3", "#de85a9", "#f8a993", "#ffd0a1", "#ffe4bd"],
      star: "#ffffff",
      cloudLight: "#ffffff",
      cloudMid: "#fbe2ec",
      cloudShade: "#d9b4d4",
      hillFar: "#7f5b99",
      treeDark: "#1c5439",
      treeMid: "#2c8a4b",
      treeLight: "#7be356",
      grassTop: "#85f255",
      grassMid: "#44ba41",
      dirtTop: "#6b331d",
      dirtMid: "#522312",
      dirtSpot: "#874326"
    }
  };

  let canvas = null;
  let ctx = null;
  let fxCanvas = null;
  let fxCtx = null;
  let fxW = 0;
  let fxH = 0;
  let staticLayer = null;
  let staticKey = "";
  let rafId = null;
  let lastFrame = 0;
  let lastDraw = 0;

  const config = {
    preset: "sunset",
    animated: true,
    speed: 1.0,
    maxFps: 60,
    highRefreshFx: false
  };

  const meteors = [];
  let nextMeteorAt = 1.2;
  const ambientMotes = Array.from({ length: 24 }, (_, i) => ({
    x: hash(i + 911),
    y: 0.08 + hash(i + 947) * 0.68,
    vx: (hash(i + 977) - 0.3) * 0.008,
    vy: -0.004 - hash(i + 997) * 0.008,
    size: hash(i + 1013) > 0.7 ? 3 : 2,
    phase: hash(i + 1031) * Math.PI * 2
  }));

  // Deterministic pseudo-random helper for crisp dither patterns & grass blades
  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  const stars = Array.from({ length: 58 }, (_, i) => ({
    x: Math.floor(hash(i + 1) * W),
    y: Math.floor(hash(i + 99) * 84) + 3,
    phase: hash(i + 201) * Math.PI * 2,
    speed: 1.4 + hash(i + 307) * 2.2,
    big: hash(i + 411) > 0.82
  }));

  const clouds = [
    { x: 24, y: 58, w: 38, h: 11, speed: 3.2 },
    { x: 118, y: 40, w: 28, h: 8, speed: 2.1 },
    { x: 215, y: 44, w: 34, h: 10, speed: 2.6 },
    { x: 150, y: 66, w: 50, h: 13, speed: 4.1 },
    { x: 268, y: 74, w: 36, h: 10, speed: 3.6 },
    { x: 60, y: 80, w: 30, h: 8, speed: 2.8 }
  ];

  const fireflies = Array.from({ length: 14 }, (_, i) => ({
    baseX: hash(i + 501) * W,
    baseY: 116 + hash(i + 601) * 32,
    phase: hash(i + 701) * Math.PI * 2,
    speed: 0.7 + hash(i + 801) * 0.9
  }));

  function buildStaticLayer(pal) {
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const g = off.getContext("2d");

    // 1. Stepped sky bands with checkerboard pixel dithering between bands
    const bands = [
      { y0: 0, y1: 18, c: pal.sky[0] },
      { y0: 18, y1: 38, c: pal.sky[1] },
      { y0: 38, y1: 60, c: pal.sky[2] },
      { y0: 60, y1: 82, c: pal.sky[3] },
      { y0: 82, y1: 102, c: pal.sky[4] },
      { y0: 102, y1: 126, c: pal.sky[5] },
      { y0: 126, y1: 150, c: pal.sky[6] }
    ];

    bands.forEach((b, idx) => {
      g.fillStyle = b.c;
      g.fillRect(0, b.y0, W, b.y1 - b.y0);
      if (idx < bands.length - 1) {
        g.fillStyle = bands[idx + 1].c;
        for (let x = 0; x < W; x++) {
          if (x % 2 === 0) g.fillRect(x, b.y1 - 2, 1, 1);
          if ((x + 1) % 2 === 0) g.fillRect(x, b.y1 - 1, 1, 1);
          if (hash(x * 13 + idx) > 0.55) g.fillRect(x, b.y1 - 3, 1, 1);
        }
      }
    });

    // 2. Distant low purple mountain / forest silhouette near horizon
    g.fillStyle = pal.hillFar;
    for (let x = 0; x < W; x++) {
      const h = Math.floor(4 + Math.sin(x * 0.05) * 3 + Math.cos(x * 0.17) * 2 + (hash(x) > 0.7 ? 1 : 0));
      g.fillRect(x, 146 - h, 1, h + 4);
    }

    // 3. Framing pixel trees on far left and right edges (just like the reference image)
    function drawTree(cx, baseY, r) {
      g.fillStyle = pal.treeDark;
      g.fillRect(cx - 2, baseY - 6, 4, 7);
      for (let dy = -r; dy <= r * 0.4; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist <= r + (hash(dx * 31 + dy * 17) - 0.5) * 1.8) {
            if (dy < -r * 0.25 && dx > -r * 0.4) g.fillStyle = pal.treeLight;
            else if (dy < r * 0.15) g.fillStyle = pal.treeMid;
            else g.fillStyle = pal.treeDark;
            g.fillRect(cx + dx, baseY - r + dy, 1, 1);
          }
        }
      }
    }

    drawTree(14, 147, 13);
    drawTree(28, 148, 9);
    drawTree(42, 149, 6);
    drawTree(306, 147, 14);
    drawTree(290, 148, 10);
    drawTree(274, 149, 6);

    // 4. Crisp pixel grass strip & earth soil floor
    g.fillStyle = pal.grassMid;
    g.fillRect(0, 148, W, 10);
    for (let x = 0; x < W; x++) {
      const blade = Math.floor(hash(x * 7 + 5) * 4);
      g.fillStyle = pal.grassTop;
      g.fillRect(x, 147 - blade, 1, blade + 3);
      if (hash(x * 19 + 3) > 0.65) {
        g.fillStyle = pal.treeDark;
        g.fillRect(x, 155, 1, 2);
      }
    }

    g.fillStyle = pal.dirtTop;
    g.fillRect(0, 157, W, 23);
    g.fillStyle = pal.dirtMid;
    g.fillRect(0, 163, W, 17);
    for (let y = 158; y < H; y += 2) {
      for (let x = 0; x < W; x += 2) {
        const r = hash(x * 29 + y * 53);
        if (r > 0.78) {
          g.fillStyle = pal.dirtSpot;
          g.fillRect(x, y, 2, 1);
        } else if (r < 0.14) {
          g.fillStyle = "#2b1008";
          g.fillRect(x, y, 2, 2);
        }
      }
    }

    return off;
  }

  function drawPixelCloud(g, x, y, w, h, pal) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    // Stepped fluffy pixel silhouette
    g.fillStyle = pal.cloudShade;
    g.fillRect(ix + 2, iy + h - 2, w - 4, 2);
    g.fillStyle = pal.cloudMid;
    g.fillRect(ix, iy + Math.floor(h * 0.45), w, Math.ceil(h * 0.45));
    g.fillStyle = pal.cloudLight;
    g.fillRect(ix + Math.floor(w * 0.18), iy + 2, Math.floor(w * 0.64), Math.floor(h * 0.5));
    g.fillRect(ix + Math.floor(w * 0.34), iy, Math.floor(w * 0.32), 3);
  }

  function syncFxCanvasSize() {
    if (!fxCanvas) fxCanvas = document.getElementById("fx-240hz-canvas");
    if (!fxCanvas) return;
    if (!config.highRefreshFx || !config.animated) {
      if (fxCtx) fxCtx.clearRect(0, 0, fxW, fxH);
      return;
    }
    const targetW = Math.min(1920, Math.max(320, window.innerWidth));
    const targetH = Math.min(1080, Math.max(240, window.innerHeight));
    if (targetW !== fxW || targetH !== fxH || !fxCtx) {
      fxW = targetW;
      fxH = targetH;
      fxCanvas.width = fxW;
      fxCanvas.height = fxH;
      fxCtx = fxCanvas.getContext("2d");
    }
  }

  function renderHighRefreshOverlay(dt, t, pal) {
    syncFxCanvasSize();
    if (!fxCtx || !config.highRefreshFx || !config.animated) return;
    fxCtx.clearRect(0, 0, fxW, fxH);

    // 1. Sub-pixel ambient starlight motes running at full 120-240fps
    for (let i = 0; i < ambientMotes.length; i++) {
      const m = ambientMotes[i];
      m.x = (m.x + m.vx * config.speed * dt + 1) % 1;
      m.y = (m.y + m.vy * config.speed * dt + 0.72) % 0.72;
      const alpha = 0.22 + 0.48 * ((Math.sin(t * 2.2 + m.phase) + 1) * 0.5);
      fxCtx.globalAlpha = alpha;
      fxCtx.fillStyle = pal.star;
      fxCtx.fillRect(m.x * fxW, m.y * fxH, m.size, m.size);
    }

    // 2. Silky 240fps diagonal shooting stars
    if (t >= nextMeteorAt && meteors.length < 2) {
      nextMeteorAt = t + 3.2 + hash(Math.floor(t * 10) + meteors.length) * 4.5;
      meteors.push({
        x: (0.25 + hash(t * 31.7) * 0.7) * fxW,
        y: (0.04 + hash(t * 19.3) * 0.24) * fxH,
        vx: -(420 + hash(t * 11.1) * 260) * config.speed,
        vy: (180 + hash(t * 7.3) * 110) * config.speed,
        life: 0,
        maxLife: 0.55 + hash(t * 5.9) * 0.35
      });
    }

    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.life += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.life >= m.maxLife || m.x < -80 || m.y > fxH + 80) {
        meteors.splice(i, 1);
        continue;
      }
      const fade = Math.sin((m.life / m.maxLife) * Math.PI);
      const grad = fxCtx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.11, m.y - m.vy * 0.11);
      grad.addColorStop(0, pal.star);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      fxCtx.globalAlpha = Math.max(0, Math.min(0.9, fade * 0.9));
      fxCtx.strokeStyle = grad;
      fxCtx.lineWidth = 2.2;
      fxCtx.beginPath();
      fxCtx.moveTo(m.x, m.y);
      fxCtx.lineTo(m.x - m.vx * 0.11, m.y - m.vy * 0.11);
      fxCtx.stroke();
      fxCtx.fillStyle = "#ffffff";
      fxCtx.fillRect(m.x - 1.5, m.y - 1.5, 3, 3);
    }
    fxCtx.globalAlpha = 1;
  }

  function renderFrame(ts) {
    if (!ctx) return;
    if (document.hidden) {
      rafId = null;
      return;
    }

    // Adaptive refresh rate policy:
    // - Desktop >=120Hz (highRefreshFx): 0ms throttle -> full native 120-240fps
    // - Mobile 120Hz: ~8ms interval (~120fps)
    // - Mobile 60Hz / fallback: ~32ms eco-smooth interval
    const minInterval = config.highRefreshFx ? 0 : config.maxFps >= 100 ? 7.5 : 32;
    if (config.animated && minInterval > 0 && lastDraw && ts - lastDraw < minInterval) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }
    lastDraw = ts;
    const dt = lastFrame ? Math.min(0.08, (ts - lastFrame) / 1000) : 0.016;
    lastFrame = ts;
    const t = ts / 1000;

    const pal = PALETTES[config.preset] || PALETTES.sunset;
    if (staticKey !== config.preset || !staticLayer) {
      staticLayer = buildStaticLayer(pal);
      staticKey = config.preset;
    }

    ctx.drawImage(staticLayer, 0, 0);

    // Twinkling stars
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const glow = Math.sin(t * s.speed + s.phase);
      if (glow > -0.35) {
        ctx.fillStyle = pal.star;
        ctx.globalAlpha = glow > 0.4 ? 0.95 : 0.5;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (s.big && glow > 0.65) {
          ctx.globalAlpha = 0.4;
          ctx.fillRect(s.x - 1, s.y, 3, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 3);
        }
      }
    }
    ctx.globalAlpha = 1;

    // Drifting pixel clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      if (config.animated) {
        c.x += c.speed * config.speed * dt;
        if (c.x > W + 12) c.x = -c.w - 10;
      }
      drawPixelCloud(ctx, c.x, c.y, c.w, c.h, pal);
    }

    // Gentle sunset fireflies near the grass
    if (config.animated) {
      for (let i = 0; i < fireflies.length; i++) {
        const f = fireflies[i];
        const fx = Math.round(f.baseX + Math.sin(t * f.speed + f.phase) * 8);
        const fy = Math.round(f.baseY + Math.cos(t * f.speed * 1.3 + f.phase) * 4);
        const alpha = (Math.sin(t * 2.5 + f.phase) + 1) * 0.4;
        if (alpha > 0.25) {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = "#ffe58f";
          ctx.fillRect(fx, fy, 1, 1);
        }
      }
      ctx.globalAlpha = 1;
    }

    renderHighRefreshOverlay(dt, t, pal);

    if (config.animated) {
      rafId = requestAnimationFrame(renderFrame);
    } else {
      rafId = null;
    }
  }

  function start() {
    if (!canvas) {
      canvas = document.getElementById("pixel-sky-canvas");
      if (!canvas) return;
      canvas.width = W;
      canvas.height = H;
      ctx = canvas.getContext("2d", { alpha: false });
      ctx.imageSmoothingEnabled = false;
      fxCanvas = document.getElementById("fx-240hz-canvas");
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && config.animated && !rafId) {
          lastFrame = 0;
          lastDraw = 0;
          rafId = requestAnimationFrame(renderFrame);
        }
      });
    }
    if (rafId) cancelAnimationFrame(rafId);
    lastFrame = 0;
    lastDraw = 0;
    syncFxCanvasSize();
    rafId = requestAnimationFrame(renderFrame);
  }

  function update(opts) {
    if (opts.preset) config.preset = opts.preset;
    if (typeof opts.animated === "boolean") config.animated = opts.animated;
    if (typeof opts.speed === "number") config.speed = opts.speed;
    if (typeof opts.maxFps === "number") config.maxFps = opts.maxFps;
    if (typeof opts.highRefreshFx === "boolean") config.highRefreshFx = opts.highRefreshFx;
    syncFxCanvasSize();
    if (config.animated) {
      if (!rafId) start();
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (ctx) renderFrame(performance.now());
    }
  }

  window.CPQT_PIXEL_BG = { start, update };
})();
