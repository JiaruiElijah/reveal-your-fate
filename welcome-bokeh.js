(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const colors = [
    [133, 88, 208],
    [158, 119, 227],
    [91, 102, 220],
    [148, 173, 241],
    [206, 173, 245],
    [105, 61, 173],
  ];
  const softness = [.16, .32, .51];
  const anchorDiscs = [
    [.06, .15, 147, .33, 0, 1], [.10, .19, 68, .32, 1, 0], [.15, .23, 44, .24, 4, 1],
    [.28, .06, 101, .31, 2, 2], [.34, .12, 40, .21, 3, 0], [.54, .09, 128, .23, 5, 2],
    [.71, .17, 104, .30, 0, 1], [.74, .12, 65, .24, 4, 1], [.83, .23, 31, .28, 3, 0],
    [.92, .29, 166, .30, 1, 2], [.88, .32, 84, .34, 2, 1], [.97, .40, 58, .28, 4, 1],
    [.04, .50, 77, .27, 2, 1], [.17, .49, 118, .24, 5, 2], [.19, .57, 51, .29, 1, 0],
    [.81, .58, 94, .26, 0, 1], [.86, .66, 62, .24, 3, 0], [.93, .54, 105, .22, 5, 2],
    [.11, .76, 185, .33, 0, 2], [.15, .79, 103, .28, 2, 1], [.21, .82, 48, .27, 4, 0],
    [.34, .86, 136, .27, 1, 2], [.39, .78, 62, .21, 3, 1], [.49, .93, 88, .29, 0, 1],
    [.62, .84, 113, .28, 5, 2], [.68, .90, 61, .25, 4, 0], [.74, .76, 145, .22, 1, 2],
    [.89, .88, 174, .31, 0, 2], [.94, .86, 94, .25, 2, 1], [.90, .95, 53, .27, 3, 0],
  ];
  let sprites;

  function createSprite(color, blur) {
    const surface = document.createElement('canvas');
    const size = 160;
    surface.width = surface.height = size;
    const ctx = surface.getContext('2d');
    const center = size / 2;
    const radius = center - 2;
    const [r, g, b] = color;
    const rgba = (alpha, tint = 0) => `rgba(${r + tint}, ${g + tint}, ${b + tint}, ${alpha})`;
    const plate = ctx.createRadialGradient(center, center, 0, center, center, radius);
    plate.addColorStop(0, rgba(.73, 10));
    plate.addColorStop(.39, rgba(.68, 6));
    plate.addColorStop(1 - blur, rgba(.64));
    plate.addColorStop(1 - blur * .45, rgba(.28));
    plate.addColorStop(1, rgba(0));
    ctx.fillStyle = plate;
    ctx.fillRect(0, 0, size, size);

    const bloom = ctx.createRadialGradient(center - radius * .20, center - radius * .22, 0,
      center - radius * .20, center - radius * .22, radius * .70);
    bloom.addColorStop(0, rgba(.24, 11));
    bloom.addColorStop(.58, rgba(.11, 8));
    bloom.addColorStop(1, rgba(0));
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, size, size);

    if (blur < .2) {
      const rim = ctx.createRadialGradient(center, center, 0, center, center, radius);
      rim.addColorStop(0, rgba(0));
      rim.addColorStop(.69, rgba(0));
      rim.addColorStop(.83, rgba(.17, 9));
      rim.addColorStop(.93, rgba(.09));
      rim.addColorStop(1, rgba(0));
      ctx.fillStyle = rim;
      ctx.fillRect(0, 0, size, size);
    }
    return surface;
  }

  function makeDiscs() {
    let state = 13738487;
    function random() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }

    const scattered = Array.from({ length: 37 }, () => {
      const x = random();
      const y = random();
      const diameter = 22 + 86 * Math.pow(random(), 1.55);
      const opacity = .11 + random() * .20;
      const color = Math.floor(random() * colors.length);
      const blur = Math.floor(random() * softness.length);
      return [x, y, diameter, opacity, color, blur];
    });

    return [...anchorDiscs, ...scattered].map(([x, y, diameter, opacity, color, blur], index) => ({
      x, y, diameter, opacity, color, blur,
      mobile: index < anchorDiscs.length || index % 3 !== 0,
      angle: random() * TAU,
      along: 11 + random() * (diameter * .31 + 24),
      across: 7 + random() * 30,
      rate: .14 + random() * .24,
      crossRate: .11 + random() * .22,
      phase: random() * TAU,
      crossPhase: random() * TAU,
      twinkle: .17 + random() * .36,
    })).sort((a, b) => b.blur - a.blur || b.diameter - a.diameter);
  }

  function mount(canvas, reducedMotion) {
    const ctx = canvas?.getContext('2d', { alpha: true });
    if (!ctx) return () => {};

    sprites ??= colors.map((color) => softness.map((blur) => createSprite(color, blur)));
    const discs = makeDiscs();
    const motionPreference = typeof reducedMotion === 'boolean'
      ? null
      : reducedMotion ?? window.matchMedia('(prefers-reduced-motion: reduce)');
    const isStill = () => motionPreference ? motionPreference.matches : reducedMotion;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let previousFrame = 0;
    let previousDraw = -Infinity;
    let time = 0;

    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!width || !height) return;

      const smallScreen = width < 600;
      const scale = Math.max(.50, Math.min(1.07, width / 1000, height / 710));
      for (const disc of discs) {
        if (smallScreen && !disc.mobile) continue;
        const along = Math.sin(disc.phase + time * disc.rate) * disc.along;
        const across = Math.sin(disc.crossPhase + time * disc.crossRate) * disc.across;
        const cosine = Math.cos(disc.angle);
        const sine = Math.sin(disc.angle);
        const x = disc.x * width + scale * (along * cosine - across * sine);
        const y = disc.y * height + scale * (along * sine + across * cosine);
        const diameter = disc.diameter * scale;
        const xGap = (x / width - .5) / (smallScreen ? .52 : .37);
        const yGap = (y / height - .5) / (smallScreen ? .21 : .22);
        const titleClearance = .26 + .74 * Math.min(1, xGap * xGap + yGap * yGap);
        const breathing = .92 + .08 * Math.cos(disc.crossPhase + time * disc.twinkle);
        ctx.globalAlpha = disc.opacity * titleClearance * breathing;
        ctx.drawImage(sprites[disc.color][disc.blur], x - diameter / 2, y - diameter / 2, diameter, diameter);
      }
      ctx.globalAlpha = 1;
    }

    function animate(timestamp) {
      if (previousFrame) time += Math.min(timestamp - previousFrame, 50) / 1000;
      previousFrame = timestamp;
      if (timestamp - previousDraw >= 31) {
        draw();
        previousDraw = timestamp;
      }
      frame = window.requestAnimationFrame(animate);
    }

    function updateMotion() {
      window.cancelAnimationFrame(frame);
      frame = 0;
      previousFrame = 0;
      if (!isStill() && !document.hidden && width && height) {
        frame = window.requestAnimationFrame(animate);
      }
    }

    function resize() {
      const bounds = canvas.getBoundingClientRect();
      const nextDpr = Math.min(1.5, window.devicePixelRatio || 1);
      if (width === bounds.width && height === bounds.height && dpr === nextDpr) return;
      width = bounds.width;
      height = bounds.height;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      draw();
      updateMotion();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', updateMotion);
    motionPreference?.addEventListener('change', updateMotion);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', updateMotion);
      motionPreference?.removeEventListener('change', updateMotion);
    };
  }

  globalThis.TarotBokeh = Object.freeze({ mount });
})();
