/* Adapted from Aarati Akkapeddi's pix2pix-drawing-app-complex-template.
 * https://github.com/AaratiAkkapeddi/pix2pix-drawing-app-complex-template
 * Keeps the p5 drawing tools and places the captured ink into the drawn card layouts.
 */

const DRAW_SIZE = 256;
const DRAW_HALF = DRAW_SIZE / 2;
const CARD_WIDTH = 151;
const ERASER_WIDTH = 10;
const HISTORY_LIMIT = 64;
const PATTERN_PREVIEW_MS = 4000;
const DIAL_REVEAL_MS = 740;
const HAND_SIZE = 3;
const FAN_SWEEP_MS = 940;
const SYMMETRY = {
  both: { vertical: true, horizontal: true, prompt: "Draw in any quadrant." },
  vertical: { vertical: true, horizontal: false, prompt: "Draw on either side of the line." },
  horizontal: { vertical: false, horizontal: true, prompt: "Draw above or below the line." },
  none: { vertical: false, horizontal: false, prompt: "Draw anywhere in the square." }
};

const frame = document.querySelector("#drawing-window");
const message = document.querySelector("#message");
const action = document.querySelector("#action");
const toolbar = document.querySelector("#drawing-tools");
const symmetryButtons = toolbar.querySelectorAll("[data-symmetry]");
const toolButtons = toolbar.querySelectorAll("[data-tool]");
const penButton = toolbar.querySelector('[data-tool="pen"]');
const penSettings = document.querySelector("#pen-settings");
const penSize = document.querySelector("#pen-size");
const penSizeValue = document.querySelector("#pen-size-value");
const undoButton = document.querySelector("#undo");
const redoButton = document.querySelector("#redo");
const welcomeStage = document.querySelector("#welcome-stage");
const welcomeCrystals = document.querySelectorAll(".welcome-crystals");
const beginButton = document.querySelector("#begin");
const soundToggle = document.querySelector("#sound-toggle");
const drawingStage = document.querySelector("#drawing-stage");
const drawingTitle = document.querySelector("#drawing-title");
const questionInput = document.querySelector("#reading-question");
const drawingBokeh = document.querySelector("#drawing-bokeh");
const dialPulse = document.querySelector(".dial-pulse");
const readingStage = document.querySelector("#reading-stage");
const readingBokeh = document.querySelector("#reading-bokeh");
const readingBackdrop = document.querySelector("#reading-backdrop");
const readingMessage = document.querySelector("#reading-message");
const readingLoading = document.querySelector("#reading-loading");
const loadingPattern = document.querySelector("#loading-pattern");
const cardScene = document.querySelector("#card-scene");
const pickFan = document.querySelector("#pick-fan");
const spread = document.querySelector("#reading-cards");
const cardTemplate = document.querySelector("#reading-card-template");
const restartButton = document.querySelector("#restart");
const viewReadingButton = document.querySelector("#read-meanings");
const resultsScene = document.querySelector("#results-scene");
const resultsTitle = document.querySelector("#results-title");
const resultsQuestion = document.querySelector("#results-question");
const resultsQuestionGroup = document.querySelector("#results-question-group");
const resultsCards = document.querySelector("#results-cards");
const resultsNextStep = document.querySelector("#results-next-step");
const resultCardTemplate = document.querySelector("#result-card-template");
const resultsTake = document.querySelector("#results-take");
const resultsDetails = document.querySelector("#results-details");
const resultsRestart = document.querySelector("#results-restart");
const meaningScene = document.querySelector("#meaning-scene");
const meaningCardStage = document.querySelector(".meaning-card-stage");
const meaningCopy = document.querySelector(".meaning-copy");
const meaningCard = document.querySelector("#meaning-card");
const meaningPosition = document.querySelector("#meaning-position");
const meaningTitle = document.querySelector("#meaning-title");
const meaningOrientation = document.querySelector("#meaning-orientation");
const meaningHeadline = document.querySelector("#meaning-headline");
const meaningBody = document.querySelector("#meaning-body");
const meaningPrevious = document.querySelector("#meaning-prev");
const meaningNext = document.querySelector("#meaning-next");
const meaningRestart = document.querySelector("#meaning-restart");
const deck = window.TarotDeck;
const readingCore = window.TarotReadingCore;
const sounds = window.TarotCardSounds;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const strokeTrail = window.TarotStrokeTrail?.create(document.querySelector("#stroke-trail"), DRAW_SIZE, reducedMotion);
const undoHistory = [];
const redoHistory = [];
const revealAnimations = [];

let canvas;
let drawingLayer;
let symmetry = "both";
let tool = "pen";
let penSettingsOpen = false;
let activeStroke = null;
let penStrokeHistory = null;
let hasInk = false;
let readingPhase = "welcome";
let reading = null;
let readingPattern = null;
let draft = null;
let meaningIndex = 0;
let meaningTransitioning = false;
let stopDrawingBokeh;
let stopReadingBokeh;
let dialBeat;
const stopWelcomeCrystals = animateWelcomeCrystals();
const stopWelcomeBokeh = window.TarotBokeh?.mount(document.querySelector("#welcome-bokeh"), reducedMotion);

window.setup = function setup() {
  pixelDensity(1);
  const surface = createCanvas(DRAW_SIZE, DRAW_SIZE);
  surface.parent(frame);
  canvas = surface.elt;

  drawingLayer = createGraphics(DRAW_SIZE, DRAW_SIZE);
  drawingLayer.pixelDensity(1);

  canvas.addEventListener("pointerdown", startStroke);
  canvas.addEventListener("pointermove", continueStroke);
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  canvas.addEventListener("lostpointercapture", endStroke);
  beginButton.addEventListener("click", beginDrawing);
  beginButton.disabled = false;
  if (soundToggle && sounds) {
    syncSoundToggle();
    soundToggle.disabled = false;
    soundToggle.addEventListener("click", () => {
      const muted = !sounds.isMuted();
      sounds.setMuted(muted);
      if (!muted) {
        void sounds.unlock();
        sounds.play("place");
      }
      syncSoundToggle();
    });
  }
  action.addEventListener("click", beginReading);
  restartButton.addEventListener("click", restartDrawing);
  viewReadingButton.addEventListener("click", showResults);
  resultsTake.addEventListener("click", () => {
    if (readingPhase === "results") window.TarotReadingExport.open(getReadingResult());
  });
  resultsDetails.addEventListener("click", () => showMeaning(0));
  resultsRestart.addEventListener("click", restartDrawing);
  meaningPrevious.addEventListener("click", previousMeaning);
  meaningNext.addEventListener("click", () => showMeaning(meaningIndex + 1));
  meaningRestart.addEventListener("click", restartDrawing);
  symmetryButtons.forEach((button) => {
    button.addEventListener("click", () => {
      symmetry = button.dataset.symmetry;
      updateInterface();
      redraw();
    });
  });
  toolButtons.forEach((button) => {
    button.addEventListener("click", () => {
      tool = button.dataset.tool;
      penSettingsOpen = tool === "pen" && !penSettingsOpen;
      updateInterface();
    });
  });
  penSize.addEventListener("input", () => {
    penSizeValue.value = penSize.value + " px";
    penSize.setAttribute("aria-valuetext", penSize.value + " pixels");
  });
  undoButton.addEventListener("click", undo);
  redoButton.addEventListener("click", redo);
  window.addEventListener("keydown", handleHistoryShortcut);

  noLoop();
  updateInterface();
};

window.draw = function draw() {
  clear();
  image(drawingLayer, 0, 0);
  // Tint the visible ink only. The card renderer reads the separate black ink layer.
  const display = drawingContext;
  display.save();
  display.globalCompositeOperation = "source-in";
  display.fillStyle = "#eee7ff";
  display.fillRect(0, 0, DRAW_SIZE, DRAW_SIZE);
  display.restore();
};

function updateInterface(error = "") {
  const blocked = readingPhase !== "drawing" || Boolean(activeStroke);
  drawingStage.dataset.symmetry = symmetry;
  drawingStage.toggleAttribute("data-inking", activeStroke?.tool === "pen");
  frame.dataset.mode = "draw";
  frame.dataset.tool = tool;
  canvas.setAttribute("aria-label", SYMMETRY[symmetry].prompt);
  message.textContent = error || SYMMETRY[symmetry].prompt;
  action.disabled = blocked || !hasInk;
  symmetryButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.symmetry === symmetry));
    button.disabled = blocked;
  });
  toolButtons.forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
    button.disabled = blocked;
  });
  penButton.setAttribute("aria-expanded", String(penSettingsOpen));
  penSettings.hidden = !penSettingsOpen;
  penSize.disabled = blocked;
  undoButton.disabled = blocked || undoHistory.length === 0;
  redoButton.disabled = blocked || redoHistory.length === 0;
}

function getPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * DRAW_SIZE / rect.width,
    y: (event.clientY - rect.top) * DRAW_SIZE / rect.height
  };
}

function startStroke(event) {
  if (event.button !== 0 || readingPhase !== "drawing" || activeStroke) return;
  if (tool === "eraser" && !hasInk) return;
  const point = getPoint(event);
  if (point.x < 0 || point.x >= DRAW_SIZE || point.y < 0 || point.y >= DRAW_SIZE) return;

  canvas.setPointerCapture(event.pointerId);
  const width = tool === "eraser" ? ERASER_WIDTH : penSize.valueAsNumber;
  if (tool === "eraser") strokeTrail?.clear();
  activeStroke = {
    pointerId: event.pointerId,
    points: [point],
    mode: SYMMETRY[symmetry],
    tool,
    width: width * DRAW_SIZE / CARD_WIDTH,
    before: readInk()
  };
  renderStroke(point, point);
  updateInterface();
}

function continueStroke(event) {
  if (event.pointerId !== activeStroke?.pointerId) return;
  const point = getPoint(event);
  point.x = constrain(point.x, 0, DRAW_SIZE);
  point.y = constrain(point.y, 0, DRAW_SIZE);
  const previous = activeStroke.points.at(-1);
  if (previous.x === point.x && previous.y === point.y) return;
  renderStroke(previous, point);
  activeStroke.points.push(point);
}

function endStroke(event) {
  if (event.pointerId !== activeStroke?.pointerId) return;
  if (event.type === "pointerup") continueStroke(event);
  const { before, tool: strokeTool, width, mode, points } = activeStroke;
  activeStroke = null;
  const after = readInk();
  if (!sameInk(before, after)) {
    undoHistory.push({ image: before, strokes: penStrokeHistory });
    if (undoHistory.length > HISTORY_LIMIT) undoHistory.shift();
    redoHistory.length = 0;
    if (strokeTool === "pen") {
      penStrokeHistory = { stroke: { width, mode, points }, previous: penStrokeHistory };
      if (event.type === "pointerup") pulseDial();
    }
  }
  hasInk = containsInk(after);
  if (!hasInk) penStrokeHistory = null;
  updateInterface();
}

function pulseDial() {
  if (reducedMotion.matches) return;
  dialBeat?.cancel();
  dialBeat = dialPulse.animate([
    { opacity: 0, transform: "scale(.86)" },
    { opacity: .9, transform: "scale(.96)", offset: .23 },
    { opacity: 0, transform: "scale(1.12)" }
  ], { duration: 620, easing: "cubic-bezier(.18,.7,.24,1)" });
}

function renderStroke(from, to) {
  const stroke = activeStroke;
  const ctx = drawingLayer.drawingContext;
  const erasing = stroke.tool === "eraser";
  const width = stroke.width;
  ctx.save();
  ctx.globalCompositeOperation = erasing ? "destination-out" : "source-over";
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";

  const reflectX = stroke.mode.vertical && (from.x !== DRAW_HALF || to.x !== DRAW_HALF);
  const reflectY = stroke.mode.horizontal && (from.y !== DRAW_HALF || to.y !== DRAW_HALF);
  for (const flipX of reflectX ? [false, true] : [false]) {
    for (const flipY of reflectY ? [false, true] : [false]) {
      const x1 = flipX ? DRAW_SIZE - from.x : from.x;
      const x2 = flipX ? DRAW_SIZE - to.x : to.x;
      const y1 = flipY ? DRAW_SIZE - from.y : from.y;
      const y2 = flipY ? DRAW_SIZE - to.y : to.y;
      ctx.beginPath();
      if (x1 === x2 && y1 === y2) {
        ctx.arc(x1, y1, width / 2, 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
      if (!erasing) strokeTrail?.emitSegment({ x: x1, y: y1 }, { x: x2, y: y2 }, width, flipX || flipY ? .55 : 1);
    }
  }

  ctx.restore();
  redraw();
}

function readInk() {
  return drawingLayer.drawingContext.getImageData(0, 0, DRAW_SIZE, DRAW_SIZE);
}

function sameInk(before, after) {
  for (let alpha = 3; alpha < after.data.length; alpha += 4) {
    if (before.data[alpha] !== after.data[alpha]) return false;
  }
  return true;
}

function containsInk(imageData) {
  for (let alpha = 3; alpha < imageData.data.length; alpha += 4) {
    if (imageData.data[alpha] > 0) return true;
  }
  return false;
}

function restoreHistory(from, to) {
  if (readingPhase !== "drawing" || activeStroke || from.length === 0) return;
  strokeTrail?.clear();
  to.push({ image: readInk(), strokes: penStrokeHistory });
  const { image: ink, strokes } = from.pop();
  penStrokeHistory = strokes;
  drawingLayer.drawingContext.putImageData(ink, 0, 0);
  hasInk = containsInk(ink);
  updateInterface();
  redraw();
}

function capturePenStrokes() {
  const strokes = [];
  for (let entry = penStrokeHistory; entry; entry = entry.previous) {
    strokes.push(entry.stroke);
  }
  return strokes.reverse();
}

function undo() {
  restoreHistory(undoHistory, redoHistory);
}

function redo() {
  restoreHistory(redoHistory, undoHistory);
}

function handleHistoryShortcut(event) {
  if (event.target === questionInput) return;
  if (!(event.ctrlKey || event.metaKey) || event.altKey || readingPhase !== "drawing") return;
  const key = event.key.toLowerCase();
  if (key !== "z" && key !== "y") return;
  event.preventDefault();
  if (key === "y" || event.shiftKey) {
    redo();
  } else {
    undo();
  }
}

function setReadingPhase(phase) {
  readingPhase = phase;
  if (soundToggle) soundToggle.hidden = phase === "welcome" || !sounds;
  welcomeStage.hidden = phase !== "welcome";
  drawingStage.hidden = phase !== "drawing";
  readingStage.hidden = phase === "welcome" || phase === "drawing";
  if (phase === "drawing") {
    stopDrawingBokeh ??= window.TarotBokeh?.mount(drawingBokeh, reducedMotion);
    readingBackdrop.hidden = true;
    readingBackdrop.removeAttribute("src");
  } else {
    stopDrawingBokeh?.();
    stopDrawingBokeh = undefined;
    dialBeat?.cancel();
    strokeTrail?.clear();
  }
  if (readingStage.hidden) {
    stopReadingBokeh?.();
    stopReadingBokeh = undefined;
  } else {
    stopReadingBokeh ??= window.TarotBokeh?.mount(readingBokeh, reducedMotion);
  }
  if (phase !== "loading") {
    readingLoading.hidden = true;
    loadingPattern.removeAttribute("src");
  }
  cardScene.hidden = phase !== "picking" && phase !== "spread";
  cardScene.dataset.mode = phase;
  pickFan.hidden = phase !== "picking";
  resultsScene.hidden = phase !== "results";
  meaningScene.hidden = phase !== "meanings";
  if (meaningScene.hidden) stopMeaningReplay();
  readingMessage.hidden = phase === "meanings" || phase === "results";
}

function syncSoundToggle() {
  const enabled = !sounds.isMuted();
  soundToggle.setAttribute("aria-pressed", String(enabled));
  soundToggle.title = enabled ? "Mute sound effects" : "Enable sound effects";
}

function animateWelcomeCrystals() {
  const art = window.TarotCrystalArt;
  if (!art) return;

  // Each strand is anchored at x, with a hanging length, pendant size, cut, and tint.
  const arrangement = {
    far: [
      [.026, .29, 55, 2, 244], [.071, .53, 68, 2, 275], [.121, .71, 88, 0, 254],
      [.170, .24, 49, 1, 284], [.205, .43, 67, 2, 251], [.249, .36, 56, 0, 277],
      [.301, .54, 73, 1, 264], [.356, .29, 50, 2, 285], [.405, .39, 58, 0, 235],
      [.454, .23, 46, 1, 262], [.516, .37, 61, 2, 248], [.562, .25, 50, 0, 279],
      [.620, .33, 59, 1, 266], [.664, .23, 44, 2, 241], [.714, .44, 63, 0, 277],
      [.760, .35, 54, 1, 247], [.813, .52, 72, 2, 265], [.872, .66, 85, 0, 277],
      [.923, .78, 72, 1, 250], [.973, .45, 57, 2, 283]
    ],
    middle: [
      [.038, .47, 89, 1, 252], [.119, .63, 108, 1, 239], [.184, .36, 81, 0, 270],
      [.228, .68, 111, 2, 268], [.287, .29, 66, 1, 253], [.380, .26, 73, 0, 282],
      [.445, .33, 82, 2, 241], [.541, .20, 64, 1, 273], [.605, .38, 97, 0, 249],
      [.693, .29, 80, 2, 276], [.761, .42, 88, 1, 249], [.853, .64, 106, 2, 255],
      [.907, .43, 87, 0, 284], [.981, .60, 100, 1, 236]
    ],
    near: [
      [.101, .72, 181, 0, 255], [.264, .40, 122, 2, 279], [.389, .28, 102, 1, 252],
      [.623, .35, 118, 2, 277], [.879, .70, 178, 1, 267], [.963, .88, 148, 2, 242]
    ]
  };
  const planes = Array.from(welcomeCrystals, (canvas, index) => ({
    canvas,
    context: canvas.getContext("2d"),
    density: [.63, .82, 1][index],
    motion: [.73, .89, 1.14][index],
    strands: arrangement[canvas.dataset.plane].map(([anchor, length, size, shape, hue], strandIndex) => ({
      anchor, length, size, shape, hue, phase: strandIndex * 2.399 + index * 1.45, index: strandIndex
    }))
  })).filter((plane) => plane.context);
  const start = performance.now();
  let width;
  let height;
  let crystalScale;
  let frameId = 0;
  let lastFrame = -Infinity;

  function drawStrand({ context, motion }, strand, time) {
    const { anchor, length, size, shape, hue, phase, index } = strand;
    const swing = Math.sin(time * (1.26 - length * .46) + phase) * (.045 + length * .037) * motion;
    const pendantSize = size * crystalScale;
    const end = height * length;
    const joint = end - pendantSize * .49;
    const beadCount = Math.max(3, Math.round(length * 12) + index % 2);
    const yaw = Math.sin(time * .68 + phase) * .67 + phase;
    const highlight = Math.max(0, Math.cos(time * .89 + phase)) ** 8;
    const beadScale = Math.min(1.35, Math.max(.62, size / 94)) * crystalScale;

    context.save();
    context.translate(width * anchor, -10);
    context.rotate(swing);
    context.strokeStyle = `hsla(${hue}, 30%, 83%, .43)`;
    context.lineWidth = .72 * motion;
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(0, joint + 3);
    context.stroke();

    for (let bead = 1; bead <= beadCount; bead += 1) {
      const section = bead / (beadCount + 1);
      const radius = (bead % 3 === 0 ? 4.8 : 2.4) * beadScale;
      context.save();
      context.translate(0, joint * (section + Math.sin(bead * 1.9 + index) * .024));
      art.drawBead(context, radius, hue + Math.sin(bead * 2) * 19, yaw + bead * .55);
      context.restore();
    }

    if (index % 3 !== 1) {
      context.save();
      context.translate(0, joint * (.52 + (index % 4) * .066));
      art.drawGem(context, pendantSize * .23, 2, yaw - .64, hue + 14, highlight * .41);
      context.restore();
    }

    context.translate(0, end);
    art.drawGem(context, pendantSize, shape, yaw, hue, .16 + highlight * .8);
    context.restore();
  }

  function drawCrystals(now) {
    const time = reducedMotion.matches ? 0 : (now - start) / 1000;
    for (const plane of planes) {
      plane.context.clearRect(0, 0, width, height);
      plane.visibleStrands.forEach((strand) => drawStrand(plane, strand, time));
    }
  }

  function tick(now) {
    if (now - lastFrame >= 29) {
      drawCrystals(now);
      lastFrame = now;
    }
    frameId = requestAnimationFrame(tick);
  }

  function resize() {
    const bounds = welcomeStage.getBoundingClientRect();
    const density = Math.min(window.devicePixelRatio || 1, 1.5);
    width = bounds.width;
    height = bounds.height;
    crystalScale = Math.min(1.22, Math.max(.46, Math.min(width / 1130, height / 700)));
    for (const plane of planes) {
      const scale = density * plane.density;
      plane.visibleStrands = width < 620 && plane.density < 1
        ? plane.strands.filter((strand) => strand.index % 2 === 0)
        : plane.strands;
      plane.canvas.width = Math.ceil(width * scale);
      plane.canvas.height = Math.ceil(height * scale);
      plane.context.setTransform(scale, 0, 0, scale, 0, 0);
    }
    drawCrystals(performance.now());
  }

  function syncMotion() {
    cancelAnimationFrame(frameId);
    if (reducedMotion.matches) drawCrystals(performance.now());
    else frameId = requestAnimationFrame(tick);
  }

  resize();
  syncMotion();
  window.addEventListener("resize", resize);
  reducedMotion.addEventListener("change", syncMotion);
  return () => {
    cancelAnimationFrame(frameId);
    window.removeEventListener("resize", resize);
    reducedMotion.removeEventListener("change", syncMotion);
  };
}

async function beginDrawing() {
  if (readingPhase !== "welcome" || beginButton.disabled) return;
  void sounds?.unlock();
  beginButton.disabled = true;
  const animated = !reducedMotion.matches;
  const departure = animated ? welcomeStage.animate([
    { opacity: 1, transform: "translateY(0)" },
    { opacity: 0, transform: "translateY(-12px)" }
  ], { duration: 270, easing: "ease-in", fill: "both" }) : null;
  if (departure) {
    await departure.finished;
    drawingStage.style.setProperty("--dial-reveal-duration", `${DIAL_REVEAL_MS}ms`);
    drawingStage.dataset.entering = "";
  }
  setReadingPhase("drawing");
  stopWelcomeCrystals?.();
  stopWelcomeBokeh?.();
  departure?.cancel();
  window.TarotCardColorizer?.preload().catch((error) => {
    console.warn("Could not warm up the card color model", error);
  });
  updateInterface();
  redraw();
  drawingStage.scrollIntoView({ block: "start" });
  drawingTitle.focus({ preventScroll: true });
  if (animated) setTimeout(() => delete drawingStage.dataset.entering, DIAL_REVEAL_MS);
}

async function beginReading() {
  if (readingPhase !== "drawing" || activeStroke || !hasInk) return;
  void sounds?.unlock();
  setReadingPhase("loading");
  action.disabled = true;
  readingMessage.textContent = "Placing your pattern…";
  readingMessage.focus({ preventScroll: true });

  try {
    // Guides are painted on the visible canvas, separate from the actual ink.
    const drawingSnapshot = drawingLayer.elt.toDataURL("image/png");
    const question = questionInput.value.trim();
    const renderer = window.TarotPatternRenderer;
    const normalizedPattern = await renderer.prepare(drawingSnapshot);
    const patternImage = normalizedPattern.toDataURL("image/png");
    loadingPattern.src = patternImage;
    await loadingPattern.decode();
    readingBackdrop.src = patternImage;
    readingBackdrop.hidden = false;
    readingLoading.style.setProperty("--pattern-preview-duration", `${PATTERN_PREVIEW_MS}ms`);
    readingLoading.hidden = false;

    const [{ image: back, colored }] = await Promise.all([
      prepareCardBack(normalizedPattern),
      new Promise((resolve) => setTimeout(resolve, PATTERN_PREVIEW_MS))
    ]);

    const shuffled = readingCore.shuffleDeck(deck);
    draft = {
      drawingSnapshot, normalizedPattern, question, strokes: capturePenStrokes(), selectedIds: [], busy: false,
      slots: Array.from({ length: HAND_SIZE }, (_, index) => createCardSlot(index, back.src))
    };
    pickFan.inert = true;
    spread.replaceChildren(...draft.slots);
    pickFan.replaceChildren(...shuffled.map((card, index) =>
      createFanCard(card, index, shuffled.length, back.src)
    ));
    cardScene.dataset.fanOpening = "";
    setReadingPhase("picking");
    readingMessage.textContent = "Unfolding the deck…";
    await openFan();
    pickFan.inert = false;
    readingMessage.textContent = colored
      ? `Choose ${HAND_SIZE} cards.`
      : `Choose ${HAND_SIZE} cards. The backs are shown in line art.`;
    pickFan.firstElementChild.focus({ preventScroll: true });
  } catch (error) {
    recoverDrawing(error);
  }
}

async function prepareCardBack(pattern) {
  const lineArt = await window.TarotPatternRenderer.renderBack(pattern, window.TarotTemplateData);
  try {
    const image = await window.TarotCardColorizer.colorize(lineArt);
    return { image, colored: true };
  } catch (error) {
    console.warn("Could not color the card back", error);
    return { image: lineArt, colored: false };
  }
}

function createFanCard(card, index, count, backSource) {
  const button = document.createElement("button");
  const back = cardTemplate.content.querySelector(".card-back").cloneNode(true);
  const position = index / (count - 1) * 2 - 1;
  button.type = "button";
  button.className = "reading-card fan-card";
  button.setAttribute("aria-label", `Draw card ${index + 1}`);
  button.style.setProperty("--fan-x", 39 * position);
  button.style.setProperty("--fan-y", 18 * position * position);
  button.style.setProperty("--fan-angle", `${32 * position}deg`);
  button.style.setProperty("--fan-order", index + 1);
  back.querySelector(".card-back-art").src = backSource;
  button.append(back);
  button.addEventListener("click", () => pickCard(card.id, button));
  return button;
}

function fanPose(x, y, angle) {
  return `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${angle})`;
}

async function openFan() {
  if (reducedMotion.matches) {
    delete cardScene.dataset.fanOpening;
    sounds?.play("rise");
    return;
  }
  const cards = Array.from(pickFan.children);
  const lead = cards.at(-1);
  const first = cards[0];
  const startX = first.offsetLeft - lead.offsetLeft;
  const startY = first.offsetTop - lead.offsetTop;
  const belowScreen = window.innerHeight - pickFan.getBoundingClientRect().top - lead.offsetTop + lead.offsetHeight;
  const poses = cards.map((card) => ({
    opacity: 1,
    transform: fanPose(card.offsetLeft - lead.offsetLeft, card.offsetTop - lead.offsetTop,
      card.style.getPropertyValue("--fan-angle"))
  }));
  sounds?.play("rise");
  const rise = lead.animate([
    { opacity: 0, transform: fanPose(startX, belowScreen, "-12deg") },
    { opacity: 1, transform: fanPose(startX, startY + 36, "-22deg"), offset: .36 },
    poses[0]
  ], { duration: 700, easing: "cubic-bezier(.21,.72,.25,1)", fill: "both" });
  await rise.finished;

  const sweepPause = 140;
  sounds?.play("fan", sweepPause);
  const sweep = lead.animate(poses, { duration: FAN_SWEEP_MS, delay: sweepPause, fill: "both" });
  rise.cancel();
  const unfold = cards.slice(0, -1).map((card, index) => {
    const angle = card.style.getPropertyValue("--fan-angle");
    return card.animate([
      { opacity: 0, transform: fanPose(14, 4, angle) },
      { opacity: 1, transform: fanPose(0, 0, angle) }
    ], {
      duration: 210,
      delay: sweepPause + index / (cards.length - 1) * FAN_SWEEP_MS,
      easing: "ease-out",
      fill: "both"
    });
  });
  const animations = [sweep, ...unfold];
  await Promise.all(animations.map((animation) => animation.finished));
  delete cardScene.dataset.fanOpening;
  animations.forEach((animation) => animation.cancel());
}

function createCardSlot(index, backSource) {
  const slot = cardTemplate.content.firstElementChild.cloneNode(true);
  const button = slot.querySelector("button");
  slot.classList.add("is-empty");
  slot.querySelector(".card-back-art").src = backSource;
  button.disabled = true;
  button.setAttribute("aria-label", `Reveal card ${index + 1}`);
  return slot;
}

async function pickCard(cardId, source) {
  if (readingPhase !== "picking" || draft.busy || source.hidden) return;
  void sounds?.unlock();
  sounds?.play("draw");
  draft.busy = true;
  const slot = draft.slots[draft.selectedIds.length];
  draft.selectedIds.push(cardId);
  readingMessage.textContent = `${draft.selectedIds.length} of ${HAND_SIZE} cards chosen.`;

  try {
    await flyCardToSlot(source, slot.querySelector("button"));
    slot.classList.remove("is-empty");
    sounds?.play("place", reducedMotion.matches ? 90 : 0);
    if (draft.selectedIds.length < HAND_SIZE) {
      pickFan.inert = false;
      draft.busy = false;
      (source.nextElementSibling?.matches(":not([hidden])")
        ? source.nextElementSibling
        : pickFan.querySelector("button:not([hidden])")).focus({ preventScroll: true });
      return;
    }

    readingMessage.focus({ preventScroll: true });
    reading = readingCore.createReading(deck, {
      selectedIds: draft.selectedIds,
      drawingSnapshot: draft.drawingSnapshot
    });
    const lineArt = await window.TarotPatternRenderer.render(
      reading.drawingSnapshot, reading.cards, window.TarotTemplateData, draft.normalizedPattern
    );
    readingMessage.textContent = "Coloring your cards…";
    const [, { fronts, failures }] = await Promise.all([
      openSpread(draft.slots.map((cardSlot) => cardSlot.querySelector("button"))),
      colorCardFronts(lineArt)
    ]);
    readingPattern = { canvas: draft.normalizedPattern, strokes: draft.strokes, question: draft.question };
    draft.slots.forEach((cardSlot, index) => {
      const button = cardSlot.querySelector("button");
      button.addEventListener("click", () => revealCard(index, cardSlot, fronts[index]));
      button.disabled = false;
    });
    draft = null;
    readingMessage.textContent = failures
      ? "Choose a card to reveal it. Some cards may appear in line art."
      : "Choose a card to reveal it.";
    spread.querySelector("button").focus({ preventScroll: true });
  } catch (error) {
    recoverDrawing(error);
  }
}

async function colorCardFronts(lineArt) {
  const colorizer = window.TarotCardColorizer;
  try {
    if (!colorizer) throw new Error("Card colorizer is unavailable.");
    await colorizer.preload();
  } catch (error) {
    console.warn("Could not load the card color model", error);
    return { fronts: lineArt, failures: lineArt.length };
  }

  const hueShifts = [-18, -12, -6, 6, 12, 18];
  const results = await Promise.allSettled(lineArt.map((front) => {
    const [hue] = hueShifts.splice(readingCore.randomInt(hueShifts.length), 1);
    return colorizer.colorize(front, hue);
  }));
  let failures = 0;
  const fronts = results.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    failures += 1;
    console.warn(`Could not color card ${index + 1}`, result.reason);
    return lineArt[index];
  });
  return { fronts, failures };
}

async function flyCardToSlot(source, destination) {
  if (reducedMotion.matches) {
    pickFan.inert = true;
    source.hidden = true;
    return;
  }
  const first = source.getBoundingClientRect();
  const last = destination.getBoundingClientRect();
  const width = source.offsetWidth;
  const height = source.offsetHeight;
  const sourceStyle = getComputedStyle(source);
  const matrix = new DOMMatrix(sourceStyle.transform);
  const angle = Math.atan2(matrix.b, matrix.a);
  const scale = Number.parseFloat(sourceStyle.scale) || 1;
  const left = first.left + first.width / 2 - width / 2;
  const top = first.top + first.height / 2 - height / 2;
  const dx = last.left + last.width / 2 - (left + width / 2);
  const dy = last.top + last.height / 2 - (top + height / 2);
  const flight = source.cloneNode(true);
  flight.classList.replace("fan-card", "flying-card");
  flight.disabled = true;
  flight.setAttribute("aria-hidden", "true");
  Object.assign(flight.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  document.body.append(flight);
  pickFan.inert = true;
  source.hidden = true;
  try {
    await flight.animate([
      { transform: `rotate(${angle}rad) scale(${scale})` },
      { transform: `translate(${dx * .58}px, ${dy * .58 - 34}px) rotate(${angle * .35}rad) scale(1.18)`, offset: .53 },
      { transform: `translate(${dx}px, ${dy}px) scale(${last.width / width}, ${last.height / height})` }
    ], { duration: 650, easing: "cubic-bezier(.26,.65,.26,1)" }).finished;
  } finally {
    flight.remove();
  }
}

async function openSpread(buttons) {
  sounds?.play("gather", reducedMotion.matches ? 160 : 0);
  if (reducedMotion.matches) {
    setReadingPhase("spread");
    return;
  }
  const remaining = Array.from(pickFan.querySelectorAll(".fan-card:not([hidden])"));
  const pivot = remaining[Math.floor(remaining.length * .72)];
  const pile = remaining.map((card, index) => card.animate([
    { transform: fanPose(0, 0, card.style.getPropertyValue("--fan-angle")) },
    { transform: fanPose(pivot.offsetLeft - card.offsetLeft + index * .35,
      pivot.offsetTop - card.offsetTop - index * .18, "6deg") }
  ], { duration: 355, delay: index * 4, easing: "cubic-bezier(.4,0,.2,1)", fill: "both" }));
  await Promise.all(pile.map((animation) => animation.finished));
  const offscreen = window.innerWidth - pickFan.getBoundingClientRect().left + 40;
  sounds?.play("sweep");
  const exit = pickFan.animate([
    { transform: "translateX(0)", opacity: 1 },
    { transform: `translateX(${offscreen}px)`, opacity: .55, offset: .86 },
    { transform: `translateX(${offscreen + 80}px)`, opacity: 0 }
  ], { duration: 510, easing: "cubic-bezier(.34,0,.58,1)", fill: "forwards" });
  await exit.finished;
  const compactRects = buttons.map((button) => button.getBoundingClientRect());
  setReadingPhase("spread");
  exit.cancel();
  pile.forEach((animation) => animation.cancel());
  await Promise.all(buttons.map((button, index) => {
    const compact = compactRects[index];
    const full = button.getBoundingClientRect();
    const x = compact.left + compact.width / 2 - full.left - full.width / 2;
    const y = compact.top + compact.height / 2 - full.top - full.height / 2;
    return button.animate([
      { transform: `translate(${x}px, ${y}px) scale(${compact.width / full.width}, ${compact.height / full.height})` },
      { transform: "none" }
    ], { duration: 520, easing: "cubic-bezier(.22,.75,.26,1)" }).finished;
  }));
}

function clearReading() {
  draft = null;
  reading = null;
  readingPattern = null;
  revealAnimations.length = 0;
  delete cardScene.dataset.fanOpening;
  pickFan.replaceChildren();
  spread.replaceChildren();
  restartButton.hidden = true;
  viewReadingButton.hidden = true;
  resultsQuestion.textContent = "";
  resultsQuestionGroup.hidden = true;
  resultsCards.replaceChildren();
  resultsNextStep.textContent = "";
  meaningCard.removeAttribute("src");
  setReadingPhase("drawing");
}

function recoverDrawing(error) {
  console.error("Could not prepare the reading", error);
  clearReading();
  updateInterface("Could not prepare the reading. Try again.");
  action.focus();
}

function revealCard(index, slot, front) {
  if (readingPhase !== "spread" || reading.cards[index].revealed) return;
  void sounds?.unlock();
  sounds?.play("flip");
  reading = readingCore.revealCard(reading, index);
  const card = reading.cards[index];
  const variantNumber = readingCore.VARIANTS.indexOf(card.variant) + 1;
  const orientation = card.reversed === true ? "reversed" : "upright";
  const button = slot.querySelector("button");
  const caption = slot.querySelector(".card-caption");
  const orientationLabel = caption.querySelector("span");

  const frontFace = slot.querySelector(".card-front");
  frontFace.replaceChildren(front);
  caption.querySelector("strong").textContent = card.name;
  orientationLabel.textContent = orientation;
  orientationLabel.dataset.orientation = orientation;
  button.setAttribute("aria-label", `Card ${index + 1}: ${card.name}, ${orientation}, layout ${variantNumber}`);
  button.setAttribute("aria-disabled", "true");
  slot.classList.toggle("is-reversed", orientation === "reversed");
  slot.classList.add("is-revealed");
  caption.hidden = false;
  const flips = slot.querySelector(".card-turn").getAnimations();
  const flipFinished = Promise.allSettled(flips.map((flip) => flip.finished));
  revealAnimations[index] = flipFinished;
  void flipFinished.then(() => {
    if (readingPhase === "spread") return playDrawingReplay(card, frontFace);
  });

  const count = readingCore.revealedCount(reading);
  readingMessage.textContent = `${count} of ${HAND_SIZE} cards revealed.`;
  if (count === HAND_SIZE) {
    const revealedReading = reading;
    Promise.allSettled(revealAnimations).then(() => {
      if (reading !== revealedReading || readingPhase !== "spread") return;
      readingMessage.textContent = "All 3 cards revealed.";
      restartButton.hidden = false;
      viewReadingButton.hidden = false;
      if (document.activeElement === button) viewReadingButton.focus();
    });
  }
}

async function playDrawingReplay(card, face) {
  if (!readingPattern?.strokes.length || !face.isConnected) return;
  let overlay;
  try {
    overlay = window.TarotPatternRenderer.createReplayOverlay(card, window.TarotTemplateData, readingPattern.canvas);
    if (!overlay) return;
    overlay.classList.toggle("is-reversed", card.reversed === true);
    face.append(overlay);
    await window.TarotStrokeReplay.play(overlay, readingPattern.strokes);
  } catch (error) {
    console.warn("Could not highlight the drawn symbol", error);
  } finally {
    overlay?.remove();
  }
}

function stopMeaningReplay() {
  meaningCardStage.querySelector(".card-stroke-replay")?.remove();
}

function getCardMeaning(index) {
  const card = reading.cards[index];
  const orientation = card.reversed === true ? "reversed" : "upright";
  const meaning = window.TarotMeanings[card.cardId][orientation];
  const image = spread.children[index].querySelector(".card-front img");
  return { card, orientation, meaning, source: image.currentSrc || image.src };
}

function showResults() {
  if (meaningTransitioning || (readingPhase !== "spread" && readingPhase !== "meanings")) return;
  if (readingCore.revealedCount(reading) !== HAND_SIZE) return;

  const { question, cards, nextStep } = getReadingResult();
  resultsQuestion.textContent = question;
  resultsQuestionGroup.hidden = !question;
  resultsCards.replaceChildren(...cards.map(({ name, orientation, headline, body, source }) => {
    const tile = resultCardTemplate.content.firstElementChild.cloneNode(true);
    const image = tile.querySelector(".result-card-art");
    image.src = source;
    image.classList.toggle("is-reversed", orientation === "reversed");
    tile.querySelector(".result-card-name").textContent = name;
    tile.querySelector(".result-card-orientation").textContent = orientation;
    tile.querySelector(".result-card-headline").textContent = headline;
    tile.querySelector(".result-card-body").textContent = body;
    return tile;
  }));
  resultsNextStep.textContent = nextStep;
  setReadingPhase("results");
  resultsScene.scrollIntoView({ block: "start" });
  resultsTitle.focus({ preventScroll: true });
}

function getReadingResult() {
  const cards = reading.cards.map((_, index) => {
    const { card, orientation, meaning, source } = getCardMeaning(index);
    return { name: card.name, orientation, source, ...meaning };
  });
  const last = cards.at(-1);
  const split = last.body.lastIndexOf(". ");
  const nextStep = last.body.slice(split + 2);
  last.body = last.body.slice(0, split + 1);
  return { question: readingPattern.question, symbol: readingPattern.canvas, cards, nextStep };
}

async function showMeaning(index) {
  if (readingPhase !== "results" && readingPhase !== "meanings") return;
  if (meaningTransitioning || readingCore.revealedCount(reading) !== HAND_SIZE || index < 0 || index >= HAND_SIZE) return;
  void sounds?.unlock();

  const fromResults = readingPhase === "results";
  const animated = !reducedMotion.matches;
  const animations = [];
  meaningTransitioning = true;
  resultsScene.inert = true;
  meaningScene.inert = true;
  stopMeaningReplay();

  try {
    if (animated) {
      await leaveMeaningView(fromResults, animations);
      meaningScene.dataset.meaningEntering = "";
    }

    renderMeaning(index);
    setReadingPhase("meanings");
    meaningScene.scrollIntoView({ block: "start" });
    animations.splice(0).forEach((animation) => animation.cancel());
    await meaningCard.decode();
    sounds?.play("page");

    if (animated) {
      await enterMeaningView(animations);
    } else {
      void playDrawingReplay(reading.cards[index], meaningCardStage);
    }
  } finally {
    delete meaningScene.dataset.meaningEntering;
    animations.forEach((animation) => animation.cancel());
    resultsScene.inert = false;
    meaningScene.inert = false;
    meaningTransitioning = false;
    if (readingPhase === "meanings") meaningTitle.focus({ preventScroll: true });
  }
}

function renderMeaning(index) {
  const { card, orientation, meaning, source } = getCardMeaning(index);
  meaningIndex = index;
  meaningCard.src = source;
  meaningCard.alt = `${card.name}, ${orientation}`;
  meaningCard.classList.toggle("is-reversed", orientation === "reversed");
  meaningPosition.textContent = `Card ${index + 1} of ${HAND_SIZE}`;
  meaningTitle.textContent = card.name;
  meaningOrientation.dataset.orientation = orientation;
  meaningOrientation.textContent = orientation;
  meaningHeadline.textContent = meaning.headline;
  meaningBody.textContent = meaning.body;
  meaningPrevious.textContent = index === 0 ? "Back to reading" : "Previous card";
  meaningNext.hidden = index === HAND_SIZE - 1;
  meaningRestart.hidden = index !== HAND_SIZE - 1;
}

async function leaveMeaningView(fromResults, animations) {
  const fade = (fromResults ? resultsScene : meaningCopy).animate([
    { opacity: 1, transform: "translateY(0)" },
    { opacity: 0, transform: "translateY(-7px)" }
  ], { duration: fromResults ? 240 : 165, easing: "ease-in", fill: "both" });
  animations.push(fade);
  await fade.finished;
  if (fromResults) return;

  const distance = meaningCardStage.getBoundingClientRect().right + 48;
  const slide = meaningCardStage.animate([
    { opacity: 1, transform: "translateX(0)" },
    { opacity: .95, transform: `translateX(${-distance * .62}px)`, offset: .68 },
    { opacity: 0, transform: `translateX(${-distance}px)` }
  ], { duration: 315, easing: "cubic-bezier(.4,0,.7,1)", fill: "both" });
  animations.push(slide);
  await slide.finished;
}

async function enterMeaningView(animations) {
  const bounds = meaningCardStage.getBoundingClientRect();
  const centerX = (window.innerWidth - bounds.left - bounds.right) / 2;
  const centerY = (window.innerHeight - bounds.top - bounds.bottom) / 2;
  const centered = `translate(${centerX}px, ${centerY}px) scale(1)`;
  const arrival = meaningCardStage.animate([
    { opacity: 0, transform: `translate(${-bounds.right - 45}px, ${centerY}px) scale(.96)`, easing: "cubic-bezier(.21,.65,.25,1)" },
    { opacity: 1, transform: centered, offset: .39 },
    { opacity: 1, transform: centered, offset: .56, easing: "cubic-bezier(.32,.02,.22,1)" },
    { opacity: 1, transform: "none" }
  ], { duration: 1450, fill: "both" });
  animations.push(arrival);
  await arrival.finished;
  void playDrawingReplay(reading.cards[meaningIndex], meaningCardStage);

  const copy = meaningCopy.animate([
    { opacity: 0, transform: "translateX(12px)" },
    { opacity: 1, transform: "translateX(0)" }
  ], { duration: 330, easing: "ease-out", fill: "both" });
  const details = Array.from(meaningCopy.children).map((line, index) => line.animate([
    { opacity: 0, transform: "translateY(10px)" },
    { opacity: 1, transform: "translateY(0)" }
  ], { duration: 290, delay: 80 + index * 60, easing: "ease-out", fill: "both" }));
  animations.push(copy, ...details);
  await Promise.all([copy, ...details].map((animation) => animation.finished));
}

function previousMeaning() {
  if (readingPhase !== "meanings" || meaningTransitioning) return;
  if (meaningIndex > 0) {
    showMeaning(meaningIndex - 1);
  } else {
    showResults();
  }
}

function restartDrawing() {
  if (meaningTransitioning) return;
  if (readingPhase !== "spread" && readingPhase !== "results" && readingPhase !== "meanings") return;
  if (readingCore.revealedCount(reading) !== HAND_SIZE) return;
  hasInk = false;
  tool = "pen";
  penSettingsOpen = false;
  penStrokeHistory = null;
  undoHistory.length = 0;
  redoHistory.length = 0;
  questionInput.value = "";
  drawingLayer.clear();
  clearReading();
  updateInterface();
  redraw();
  penButton.focus({ preventScroll: true });
}
