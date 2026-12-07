(function () {
  "use strict";

  const DRAW_SIZE = 256;
  const QUARTER_SIZE = DRAW_SIZE / 2;
  const NORMALIZED_EXTENT = 224;
  const MIN_SOURCE_EXTENT = 48;
  const INK_ALPHA = 8;
  const CARD_WIDTH = 1000;
  const CARD_HEIGHT = 1700;
  const STAMP_REFERENCE = /href=["']#ttp09-((?:whole|quarter)-[A-Za-z0-9]+)["']/g;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const normalizations = new WeakMap();
  let replayId = 0;

  function makeCanvas(size) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }

  async function decodeImage(source) {
    const image = new Image();
    image.alt = "";
    image.src = source;
    await image.decode();
    return image;
  }

  function normalizeDrawing(source) {
    const original = makeCanvas(DRAW_SIZE);
    const context = original.getContext("2d", { willReadFrequently: true });
    context.drawImage(source, 0, 0);
    const { data } = context.getImageData(0, 0, DRAW_SIZE, DRAW_SIZE);
    let left = DRAW_SIZE;
    let top = DRAW_SIZE;
    let right = -1;
    let bottom = -1;

    for (let y = 0; y < DRAW_SIZE; y++) {
      for (let x = 0; x < DRAW_SIZE; x++) {
        if (data[(y * DRAW_SIZE + x) * 4 + 3] <= INK_ALPHA) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) throw new Error("There is no ink to place on the cards.");

    const width = right - left + 1;
    const height = bottom - top + 1;
    const scale = NORMALIZED_EXTENT / Math.max(width, height, MIN_SOURCE_EXTENT);
    const x = (DRAW_SIZE - width * scale) / 2 - left * scale;
    const y = (DRAW_SIZE - height * scale) / 2 - top * scale;
    const whole = makeCanvas(DRAW_SIZE);
    const wholeContext = whole.getContext("2d", { willReadFrequently: true });
    wholeContext.drawImage(original, x, y, DRAW_SIZE * scale, DRAW_SIZE * scale);
    normalizations.set(whole, { scale, x, y });
    return whole;
  }

  function selectFragment(whole) {
    const { data } = whole.getContext("2d").getImageData(0, 0, DRAW_SIZE, DRAW_SIZE);
    const inkByQuadrant = [0, 0, 0, 0];
    for (let y = 0; y < DRAW_SIZE; y++) {
      for (let x = 0; x < DRAW_SIZE; x++) {
        const opacity = data[(y * DRAW_SIZE + x) * 4 + 3];
        if (opacity > INK_ALPHA) {
          const row = y < QUARTER_SIZE ? 0 : 2;
          const column = x < QUARTER_SIZE ? 0 : 1;
          inkByQuadrant[row + column] += opacity;
        }
      }
    }

    // Default to the top-left on ties. With freehand symmetry modes the richest
    // quadrant might be elsewhere, so reflect it into the same placement space.
    const selected = inkByQuadrant.indexOf(Math.max(...inkByQuadrant));
    const right = selected % 2 === 1;
    const bottom = selected >= 2;
    const fragment = makeCanvas(QUARTER_SIZE);
    const fragmentContext = fragment.getContext("2d");
    fragmentContext.translate(right ? QUARTER_SIZE : 0, bottom ? QUARTER_SIZE : 0);
    fragmentContext.scale(right ? -1 : 1, bottom ? -1 : 1);
    fragmentContext.drawImage(whole,
      right ? QUARTER_SIZE : 0, bottom ? QUARTER_SIZE : 0,
      QUARTER_SIZE, QUARTER_SIZE, 0, 0, QUARTER_SIZE, QUARTER_SIZE);
    return fragment;
  }

  function bakeStamp(source, radius) {
    const stamp = makeCanvas(source.width);
    const context = stamp.getContext("2d");
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      context.drawImage(source, Math.cos(angle) * radius, Math.sin(angle) * radius);
    }
    context.drawImage(source, 0, 0);
    return stamp.toDataURL("image/png");
  }

  function bakeFragment(whole, radius) {
    const normalization = normalizations.get(whole);
    if (!normalization) return bakeStamp(selectFragment(whole), radius);
    normalization.fragment ??= selectFragment(whole);
    normalization.fragmentStamps ??= new Map();
    if (!normalization.fragmentStamps.has(radius)) {
      normalization.fragmentStamps.set(radius, bakeStamp(normalization.fragment, radius));
    }
    return normalization.fragmentStamps.get(radius);
  }

  function checkSnapshot(drawingSnapshot) {
    if (typeof drawingSnapshot !== "string" || !drawingSnapshot.startsWith("data:image/png;base64,")) {
      throw new TypeError("Expected a PNG snapshot of the drawing.");
    }
  }

  async function prepare(drawingSnapshot) {
    checkSnapshot(drawingSnapshot);
    const drawing = await decodeImage(drawingSnapshot);
    if (drawing.naturalWidth !== DRAW_SIZE || drawing.naturalHeight !== DRAW_SIZE) {
      throw new Error("Expected a 256 × 256 drawing snapshot.");
    }
    return normalizeDrawing(drawing);
  }

  async function render(drawingSnapshot, drawnCards, templateData, preparedDrawing) {
    checkSnapshot(drawingSnapshot);
    if (!Array.isArray(drawnCards) || drawnCards.length !== 3 ||
        !templateData?.frame || !Array.isArray(templateData.profiles) || !templateData.cards) {
      throw new TypeError("Expected three dealt cards and the tarot template data.");
    }
    const bodies = drawnCards.map(({ cardId, variant }) => {
      const body = templateData.cards[cardId]?.[variant];
      if (typeof body !== "string") throw new Error(`Missing card template for ${cardId}, layout ${variant}.`);
      return body;
    });

    const whole = preparedDrawing ?? await prepare(drawingSnapshot);
    if (whole.width !== DRAW_SIZE || whole.height !== DRAW_SIZE || typeof whole.getContext !== "function") {
      throw new TypeError("Expected a 256 × 256 prepared drawing canvas.");
    }
    const profileByKey = new Map(templateData.profiles.map((profile) => [profile.key, profile]));
    const stampKeys = bodies.map((body) => [...new Set(Array.from(body.matchAll(STAMP_REFERENCE), (match) => match[1]))]);
    const stamps = new Map();
    for (const key of new Set(stampKeys.flat())) {
      const profile = profileByKey.get(key);
      if (!profile || !["whole", "quarter"].includes(profile.type) || !Number.isFinite(profile.radius) || profile.radius < 0) {
        throw new Error(`Missing or invalid ink stamp profile: ${key}.`);
      }
      const size = profile.type === "whole" ? DRAW_SIZE : QUARTER_SIZE;
      const data = profile.type === "whole" ? bakeStamp(whole, profile.radius) : bakeFragment(whole, profile.radius);
      stamps.set(key, `<g id="ttp09-${key}"><image href="${data}" x="-128" y="-128" width="${size}" height="${size}"/></g>`);
    }

    const frame = `<g id="ttp09-frame"><image href="${templateData.frame}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}"/></g>`;
    return Promise.all(bodies.map((body, index) => {
      const definitions = stampKeys[index].map((key) => stamps.get(key)).join("");
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}"><defs>${frame}${definitions}</defs>${body}</svg>`;
      return decodeImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    }));
  }

  async function renderBack(preparedDrawing, templateData) {
    if (preparedDrawing?.width !== DRAW_SIZE || preparedDrawing.height !== DRAW_SIZE ||
        typeof preparedDrawing.toDataURL !== "function" || !templateData?.frame) {
      throw new TypeError("Expected the prepared drawing canvas and the tarot frame.");
    }

    // Rebalance the existing border around the wider mark on the back.
    // Reusing the full-width frame here would put its inner rules over the ink.
    const frameBands = [
      { x: 0, width: 124, sourceX: 0, sourceWidth: 180 },
      { x: 124, width: 752, sourceX: 180, sourceWidth: 640 },
      { x: 876, width: 124, sourceX: 820, sourceWidth: 180 },
    ].map(({ x, width, sourceX, sourceWidth }) =>
      `<svg x="${x}" width="${width}" height="${CARD_HEIGHT}" viewBox="${sourceX} 0 ${sourceWidth} ${CARD_HEIGHT}" preserveAspectRatio="none" overflow="hidden"><use href="#back-frame"/></svg>`
    ).join("");
    const markSize = 824;
    const markX = (CARD_WIDTH - markSize) / 2;
    const markY = (CARD_HEIGHT - markSize) / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">
      <defs>
        <image id="back-frame" href="${templateData.frame}" width="${CARD_WIDTH}" height="${CARD_HEIGHT}"/>
        <g id="back-finial" fill="none" stroke="black" stroke-linecap="round" stroke-linejoin="round">
          <path d="M500 249 588 330 500 411 412 330Z" stroke-width="12"/>
          <path d="M500 279 555 330 500 381 445 330Z" stroke-width="8"/>
          <path d="M242 330H333L382 282H413M758 330H667L618 282H587" stroke-width="11"/>
          <path d="M296 366H349L388 405H430M704 366H651L612 405H570" stroke-width="8"/>
          <path d="M500 315 516 330 500 345 484 330Z" fill="black" stroke="none"/>
        </g>
      </defs>
      <rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="white"/>
      ${frameBands}
      <rect x="124" y="180" width="752" height="1340" fill="white"/>
      <use href="#back-finial"/>
      <use href="#back-finial" transform="translate(0 ${CARD_HEIGHT}) scale(1 -1)"/>
      <image href="${preparedDrawing.toDataURL("image/png")}" x="${markX}" y="${markY}" width="${markSize}" height="${markSize}"/>
    </svg>`;
    return decodeImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  }

  function svgNode(name, attributes = {}) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    return node;
  }

  function placeStamp(content, stamp, template, clips) {
    let placed = content;
    for (let author = stamp; author !== template; author = author.parentElement) {
      const group = svgNode("g");
      const transform = author.getAttribute("transform");
      if (transform) group.setAttribute("transform", transform);
      const clip = author.getAttribute("clip-path")?.match(/^url\(#([^)]*)\)$/);
      if (clip && clips.has(clip[1])) group.setAttribute("clip-path", `url(#${clips.get(clip[1])})`);
      group.append(placed);
      placed = group;
    }
    return placed;
  }

  function createReplayFragments(template, templateData, preparedDrawing, defs, clips, prefix) {
    const fragments = svgNode("g", { "data-replay-fragments": "", visibility: "hidden" });
    const tintId = `${prefix}-fragment-color`;
    const tint = svgNode("filter", {
      id: tintId, x: "0%", y: "0%", width: "100%", height: "100%",
      "color-interpolation-filters": "sRGB"
    });
    tint.append(
      svgNode("feFlood", { "flood-color": "#f2caff", result: "color" }),
      svgNode("feComposite", { in: "color", in2: "SourceAlpha", operator: "in" })
    );
    defs.append(tint);

    const fragmentIds = new Map();
    for (const stamp of template.querySelectorAll('use[href^="#ttp09-quarter-"]')) {
      const key = stamp.getAttribute("href").slice("#ttp09-".length);
      if (!fragmentIds.has(key)) {
        const profile = templateData.profiles?.find((entry) => entry.key === key && entry.type === "quarter");
        if (!profile || !Number.isFinite(profile.radius) || profile.radius < 0) continue;
        const id = `${prefix}-${key}`;
        fragmentIds.set(key, id);
        defs.append(svgNode("image", {
          id,
          href: bakeFragment(preparedDrawing, profile.radius),
          x: -QUARTER_SIZE, y: -QUARTER_SIZE,
          width: QUARTER_SIZE, height: QUARTER_SIZE,
          filter: `url(#${tintId})`
        }));
      }
      const image = svgNode("use", { href: `#${fragmentIds.get(key)}` });
      fragments.append(placeStamp(image, stamp, template, clips));
    }
    return fragments;
  }

  function createReplayOverlay(card, templateData, preparedDrawing) {
    const body = templateData?.cards?.[card?.cardId]?.[card?.variant];
    const normalization = normalizations.get(preparedDrawing);
    if (!normalization || typeof body !== "string") return null;

    const template = new DOMParser().parseFromString(
      `<svg xmlns="${SVG_NS}">${body}</svg>`, "image/svg+xml"
    ).documentElement;
    // Each authored layout has one whole stamp. Its quarter stamps are ornaments.
    const stamp = template.querySelector('use[href^="#ttp09-whole-"]');
    if (!stamp) return null;

    const overlay = svgNode("svg", {
      class: "card-stroke-replay",
      "aria-hidden": "true",
      "pointer-events": "none",
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      preserveAspectRatio: "none",
      viewBox: `0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`
    });
    const defs = svgNode("defs");
    overlay.append(defs);
    const prefix = `tarot-replay-${++replayId}`;
    const clips = new Map();
    for (const authoredClip of template.querySelectorAll("clipPath[id]")) {
      const clip = document.importNode(authoredClip, true);
      clips.set(clip.id, `${prefix}-clip-${clips.size}`);
      clip.id = clips.get(clip.id);
      defs.append(clip);
    }

    normalization.maskSource ??= preparedDrawing.toDataURL("image/png");
    const maskId = `${prefix}-ink`;
    const mask = svgNode("mask", {
      id: maskId, "mask-type": "alpha", maskUnits: "userSpaceOnUse",
      x: 0, y: 0, width: DRAW_SIZE, height: DRAW_SIZE
    });
    mask.append(svgNode("image", { href: normalization.maskSource, width: DRAW_SIZE, height: DRAW_SIZE }));
    defs.append(mask);

    const { scale, x, y } = normalization;
    const ink = svgNode("g", {
      "data-replay-ink": "",
      transform: `matrix(${scale} 0 0 ${scale} ${x} ${y})`
    });
    const maskedInk = svgNode("g", { mask: `url(#${maskId})` });
    maskedInk.append(ink);
    // Match the bitmap origin used by the authored stamp definitions.
    const placedInk = svgNode("g", { transform: `translate(-${QUARTER_SIZE} -${QUARTER_SIZE})` });
    placedInk.append(maskedInk);
    overlay.append(
      placeStamp(placedInk, stamp, template, clips),
      createReplayFragments(template, templateData, preparedDrawing, defs, clips, prefix)
    );
    return overlay;
  }

  globalThis.TarotPatternRenderer = Object.freeze({ prepare, render, renderBack, createReplayOverlay });
}());
