(() => {
  'use strict';

  const TAU = Math.PI * 2;
  const FRESH_INK_LIFE = 500;
  const MAX_FRESH_SEGMENTS = 1024;
  const MAX_PARTICLES = 144;
  const colors = ['255, 246, 228', '230, 222, 255', '184, 151, 252'];
  const freshViolet = [185, 97, 255];
  const settledLilac = [238, 231, 255];

  function inkColor(progress) {
    const ease = progress * progress * (3 - 2 * progress);
    const channels = freshViolet.map((channel, index) => Math.round(channel + (settledLilac[index] - channel) * ease));
    return `rgb(${channels.join(', ')})`;
  }

  function makeGlow(canvas, color) {
    const surface = typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(32, 32)
      : canvas.ownerDocument.createElement('canvas');
    surface.width = surface.height = 32;
    const context = surface.getContext('2d');
    const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 15);
    gradient.addColorStop(0, `rgba(${color}, 1)`);
    gradient.addColorStop(.22, `rgba(${color}, .88)`);
    gradient.addColorStop(.42, `rgba(${color}, .32)`);
    gradient.addColorStop(.71, `rgba(${color}, .10)`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 32, 32);
    return surface;
  }

  function create(canvas, logicalSize, reducedMotion) {
    const context = canvas?.getContext('2d');
    if (!context || !Number.isFinite(logicalSize) || logicalSize <= 0) {
      return { emitSegment() {}, clear() {} };
    }

    canvas.width = canvas.height = Math.ceil(logicalSize * 2);
    const backingScale = canvas.width / logicalSize;
    const preference = reducedMotion ?? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const isReduced = () => typeof preference === 'boolean' ? preference : preference?.matches;
    const freshSegments = [];
    const particles = [];
    let glows;
    let frame = 0;

    function wipe() {
      context.setTransform(backingScale, 0, 0, backingScale, 0, 0);
      context.clearRect(0, 0, logicalSize, logicalSize);
    }

    function clear() {
      if (frame) globalThis.cancelAnimationFrame(frame);
      frame = 0;
      freshSegments.length = 0;
      particles.length = 0;
      wipe();
    }

    function drawFreshInk(now) {
      let active = 0;
      context.globalAlpha = 1;
      for (const segment of freshSegments) {
        const progress = Math.max(0, now - segment.born) / FRESH_INK_LIFE;
        if (progress >= 1) continue;
        freshSegments[active++] = segment;

        const { x1, y1, x2, y2, width } = segment;
        context.beginPath();
        if (x1 === x2 && y1 === y2) {
          context.fillStyle = inkColor(progress);
          context.arc(x1, y1, width / 2, 0, TAU);
          context.fill();
        } else {
          context.strokeStyle = inkColor(progress);
          context.lineWidth = width;
          context.moveTo(x1, y1);
          context.lineTo(x2, y2);
          context.stroke();
        }
      }
      freshSegments.length = active;
    }

    function draw(now) {
      frame = 0;
      if (isReduced()) {
        clear();
        return;
      }
      wipe();
      context.save();
      context.lineCap = 'round';
      drawFreshInk(now);
      let active = 0;

      for (const particle of particles) {
        const age = Math.max(0, now - particle.born);
        const progress = age / particle.life;
        if (progress >= 1) continue;
        particles[active++] = particle;

        const seconds = age / 1000;
        const travel = seconds * (1 - progress * .31);
        const x = particle.x + particle.vx * travel;
        const y = particle.y + particle.vy * travel - 4 * seconds * seconds;
        const radius = particle.radius * (1 - progress * .44);
        const rise = .54 + .46 * Math.min(1, age / 23);
        const fade = Math.pow(1 - progress, 1.55);
        const opacity = particle.opacity * rise * fade;
        context.globalAlpha = opacity;
        context.drawImage(glows[particle.color], x - radius * 2.45, y - radius * 2.45, radius * 4.9, radius * 4.9);

        if (particle.glint) {
          context.globalAlpha = opacity * .72;
          context.strokeStyle = `rgb(${colors[particle.color]})`;
          context.lineWidth = radius * .54;
          const tailLength = .063 * (1 - progress * .68);
          context.beginPath();
          context.moveTo(x + particle.vx * tailLength * .42, y + particle.vy * tailLength * .42);
          context.lineTo(x - particle.vx * tailLength, y - particle.vy * tailLength);
          context.stroke();
        }
      }

      context.restore();
      particles.length = active;
      if (active || freshSegments.length) frame = globalThis.requestAnimationFrame(draw);
    }

    function emitSegment(from, to, width, strength = 1) {
      if (isReduced()) return;
      if (![from?.x, from?.y, to?.x, to?.y, width, strength].every(Number.isFinite) || width <= 0 || strength <= 0) return;

      const born = globalThis.performance.now();
      freshSegments.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, width, born });
      if (freshSegments.length > MAX_FRESH_SEGMENTS) freshSegments.shift();
      if (!frame) frame = globalThis.requestAnimationFrame(draw);

      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distance = Math.hypot(dx, dy);
      const weight = Math.min(1, strength);
      const spacing = Math.max(4.1, 3.2 + width * .24);
      const expected = distance ? Math.min(9, distance / spacing * weight) : 1.85 * weight;
      const count = Math.floor(expected + Math.random());
      if (!count) return;

      glows ??= colors.map((color) => makeGlow(canvas, color));
      for (let index = 0; index < count; index++) {
        const along = (index + .14 + Math.random() * .72) / count;
        const angle = distance ? Math.atan2(dy, dx) : Math.random() * TAU;
        const forwardX = Math.cos(angle);
        const forwardY = Math.sin(angle);
        const drift = (Math.random() - .5) * 36;
        const side = (Math.random() < .5 ? -1 : 1) * (.4 + width * .40 + Math.random() * (3.2 + width * .36));
        const lag = Math.random() * (1.7 + width * .29);
        const speed = 9 + Math.random() * 25 + Math.min(75, distance) * .12;
        const colorChoice = Math.random();
        particles.push({
          x: from.x + dx * along - forwardX * lag - forwardY * side,
          y: from.y + dy * along - forwardY * lag + forwardX * side,
          vx: -forwardX * speed - forwardY * drift,
          vy: -forwardY * speed + forwardX * drift - 4,
          radius: .56 + Math.random() * .75 + Math.sqrt(width) * .052,
          life: 250 + Math.random() * 335,
          opacity: (.56 + Math.random() * .40) * (.32 + weight * .68),
          color: colorChoice < .35 ? 0 : colorChoice < .82 ? 1 : 2,
          glint: Math.random() < .23 * weight,
          born,
        });
      }

      if (particles.length > MAX_PARTICLES) particles.splice(0, particles.length - MAX_PARTICLES);
    }

    return { emitSegment, clear };
  }

  globalThis.TarotStrokeTrail = Object.freeze({ create });
})();
