(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const DRAW_SIZE = 256;
  const HOLD_MS = 2200;
  const FADE_MS = 600;
  const REDUCED_HOLD_MS = 240;
  const REDUCED_FADE_MS = 140;
  const TRACK_COLOR = "#dcaeff";
  const TIP_COLOR = "#fff9ff";
  const activePlays = new WeakMap();
  let nextId = 0;

  function svgNode(document, name, attributes) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function planStrokes(strokes) {
    const usable = [];
    for (const stroke of strokes) {
      if (!Number.isFinite(stroke?.width) || stroke.width <= 0 || !Array.isArray(stroke.points)) continue;
      const points = [];
      let length = 0;
      for (const point of stroke.points) {
        const [x, y] = Array.isArray(point) ? point : [point?.x, point?.y];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        const previous = points.at(-1);
        if (previous) {
          const segmentLength = Math.hypot(x - previous[0], y - previous[1]);
          if (!segmentLength) continue;
          length += segmentLength;
        }
        points.push([x, y]);
      }
      if (!points.length) continue;
      usable.push({ points, length, width: stroke.width, mode: stroke.mode });
    }

    const length = usable.reduce((sum, stroke) => sum + stroke.length, 0);
    const taps = usable.filter((stroke) => !stroke.length).length;
    const lifts = Math.max(0, usable.length - 1);
    const penLift = Math.min(56, 450 / Math.max(1, lifts));
    const tapTime = Math.min(210, 580 / Math.max(1, taps));
    const pauseTime = lifts * penLift + taps * tapTime;
    const drawingTime = Math.min(3800 - pauseTime, 1080 + length * 2.25 + Math.min(10, usable.length - taps) * 95);
    const millisecondsPerUnit = length ? drawingTime / length : 0;
    let end = 0;
    const plan = usable.map((stroke, index) => {
      const start = end + (index ? penLift : 0);
      const duration = stroke.length ? stroke.length * millisecondsPerUnit : tapTime;
      end = start + duration;
      return { ...stroke, start, duration };
    });
    return { plan, end };
  }

  function makeStroke(layer, { points, length, width, mode }) {
    const document = layer.ownerDocument;
    const id = `card-stroke-replay-${++nextId}`;
    const master = svgNode(document, "g", { id });
    layer.append(master);
    let ink;
    let tip;

    if (length) {
      const [first, ...rest] = points;
      const d = `M${first.join(" ")}${rest.map((point) => `L${point.join(" ")}`).join("")}`;
      const geometry = { d, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" };
      ink = svgNode(document, "path", {
        ...geometry,
        class: "card-stroke-replay-track",
        stroke: TRACK_COLOR,
        "stroke-width": width,
        "stroke-opacity": ".94",
      });
      tip = svgNode(document, "path", {
        ...geometry,
        class: "card-stroke-replay-tip",
        stroke: TIP_COLOR,
        "stroke-width": width * .9,
      });
    } else {
      const [cx, cy] = points[0];
      ink = svgNode(document, "circle", {
        class: "card-stroke-replay-track", cx, cy, r: width / 2, fill: TRACK_COLOR,
      });
      tip = svgNode(document, "circle", {
        class: "card-stroke-replay-tip", cx, cy, r: width * .43, fill: TIP_COLOR,
      });
    }
    master.append(ink, tip);

    const halfway = DRAW_SIZE / 2;
    const reflectX = mode?.vertical && points.some(([x]) => x !== halfway);
    const reflectY = mode?.horizontal && points.some(([, y]) => y !== halfway);
    for (const flipX of reflectX ? [false, true] : [false]) {
      for (const flipY of reflectY ? [false, true] : [false]) {
        if (!flipX && !flipY) continue;
        const transform = `translate(${flipX ? DRAW_SIZE : 0} ${flipY ? DRAW_SIZE : 0}) scale(${flipX ? -1 : 1} ${flipY ? -1 : 1})`;
        layer.append(svgNode(document, "use", { href: `#${id}`, transform }));
      }
    }

    if (!length) {
      return (progress) => {
        ink.setAttribute("fill-opacity", .78 + .16 * progress);
        tip.setAttribute("fill-opacity", .38 + Math.sin(Math.PI * progress) * .62);
      };
    }

    return (progress) => {
      const distance = length * progress;
      if (progress >= 1) {
        ink.setAttribute("stroke-dasharray", "none");
        tip.setAttribute("visibility", "visible");
        tip.setAttribute("stroke-dasharray", "none");
        tip.setAttribute("stroke-width", width * .46);
        tip.setAttribute("stroke-opacity", ".38");
        return;
      }

      const trailLength = Math.min(distance, 33 + width * .8);
      ink.setAttribute("stroke-dasharray", `${length} ${length}`);
      ink.setAttribute("stroke-dashoffset", length - distance);
      tip.setAttribute("visibility", progress > 0 ? "visible" : "hidden");
      if (trailLength > 0) {
        tip.setAttribute("stroke-dasharray", `${trailLength} ${length + trailLength}`);
        tip.setAttribute("stroke-dashoffset", trailLength - distance);
      }
    };
  }

  function play(overlay, strokes) {
    if (!overlay?.isConnected) return Promise.resolve();
    if (activePlays.has(overlay)) return activePlays.get(overlay);
    const target = overlay.querySelector("[data-replay-ink]");
    const { plan, end } = planStrokes(Array.isArray(strokes) ? strokes : []);
    if (!target || !plan.length) {
      overlay.remove();
      return Promise.resolve();
    }

    const document = overlay.ownerDocument;
    const view = document.defaultView;
    const motion = view.matchMedia("(prefers-reduced-motion: reduce)");
    const fragments = overlay.querySelector("[data-replay-fragments]");
    fragments?.setAttribute("visibility", "hidden");
    const layer = svgNode(document, "g", { "data-replay-glow": "", "pointer-events": "none" });
    target.append(layer);
    overlay.setAttribute("data-card-stroke-replay", "");
    overlay.setAttribute("aria-hidden", "true");

    const promise = new Promise((resolve) => {
      let frame = 0;
      let begun = null;
      let completedAt = null;
      let staticSince = null;
      let cursor = 0;
      let paintStroke;
      let finished = false;
      const observer = new view.MutationObserver(() => {
        if (!overlay.isConnected) finish();
      });

      function finish() {
        if (finished) return;
        finished = true;
        view.cancelAnimationFrame(frame);
        observer.disconnect();
        activePlays.delete(overlay);
        overlay.remove();
        resolve();
      }

      function paintThrough(elapsed) {
        while (cursor < plan.length) {
          const stroke = plan[cursor];
          if (elapsed < stroke.start) return;
          paintStroke ??= makeStroke(layer, stroke);
          const progress = elapsed >= stroke.start + stroke.duration ? 1 : (elapsed - stroke.start) / stroke.duration;
          paintStroke(progress);
          if (progress < 1) return;
          cursor++;
          paintStroke = null;
        }
      }

      function tick(now) {
        if (!overlay.isConnected) return finish();
        begun ??= now;
        if (motion.matches) staticSince ??= now;
        const reduced = staticSince !== null;
        paintThrough(reduced ? end : now - begun);

        if (cursor === plan.length && completedAt === null) {
          completedAt = now;
          fragments?.setAttribute("visibility", "visible");
          globalThis.TarotCardSounds?.play("seal");
        }

        const visibleSince = reduced ? staticSince : completedAt;
        const holdTime = reduced ? REDUCED_HOLD_MS : HOLD_MS;
        const fadeTime = reduced ? REDUCED_FADE_MS : FADE_MS;
        const fade = visibleSince === null ? 0 : (now - visibleSince - holdTime) / fadeTime;
        if (fade >= 1) return finish();
        overlay.style.opacity = fade <= 0 ? "1" : 1 - fade * fade * (3 - 2 * fade);
        frame = view.requestAnimationFrame(tick);
      }

      observer.observe(document, { childList: true, subtree: true });
      frame = view.requestAnimationFrame(tick);
    });
    activePlays.set(overlay, promise);
    return promise;
  }

  globalThis.TarotStrokeReplay = Object.freeze({ play });
}());
