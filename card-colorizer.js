(() => {
  "use strict";

  const MODEL_PATH = "./assets/pix2pix_v2_step95700.pict";
  const MODEL_SIZE = 256;
  const LOAD_LIMIT_MS = 90_000;
  const TRANSFER_LIMIT_MS = 45_000;
  const DECODE_LIMIT_MS = 12_000;
  let loading;
  let transferQueue = Promise.resolve();

  function withTimeout(promise, milliseconds, message) {
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    });
    return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
  }

  function preload() {
    if (!loading) {
      const ml5 = globalThis.ml5;
      if (typeof ml5?.pix2pix !== "function") {
        return Promise.reject(new Error("The Pix2Pix library is unavailable."));
      }
      loading = Promise.resolve().then(() => ml5.pix2pix(MODEL_PATH)).then((model) => {
        if (typeof model?.transfer !== "function") {
          throw new Error("The Pix2Pix model is invalid.");
        }
        return model;
      }).catch((error) => {
        loading = undefined;
        throw new Error("Could not load the Pix2Pix model.", { cause: error });
      });
    }
    // Keep the original download shared even if a waiting caller times out.
    return withTimeout(loading, LOAD_LIMIT_MS, "The Pix2Pix model took too long to load.");
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("The browser could not create a drawing surface.");
    return { canvas, context };
  }

  async function transferCard(model, front, hue) {
    await withTimeout(front.decode(), DECODE_LIMIT_MS, "The card line drawing took too long to decode.");
    if (!front.naturalWidth || !front.naturalHeight) throw new Error("The card line drawing is empty.");

    // Match the training padding: a 1000 × 1700 card fits at (52, 0) with size 151 × 256.
    const scale = MODEL_SIZE / Math.max(front.naturalWidth, front.naturalHeight);
    const width = Math.max(1, Math.round(front.naturalWidth * scale));
    const height = Math.max(1, Math.round(front.naturalHeight * scale));
    const x = Math.floor((MODEL_SIZE - width) / 2);
    const y = Math.floor((MODEL_SIZE - height) / 2);
    const input = makeCanvas(MODEL_SIZE, MODEL_SIZE);
    input.context.fillStyle = "#fff";
    input.context.fillRect(0, 0, MODEL_SIZE, MODEL_SIZE);
    input.context.imageSmoothingQuality = "high";
    input.context.drawImage(front, x, y, width, height);

    let inference;
    // In ml5 0.1.1, the tensor work and output serialization run before transfer's first await.
    globalThis.ml5.tf.tidy(() => {
      inference = model.transfer(input.canvas);
    });
    const generated = await withTimeout(inference, TRANSFER_LIMIT_MS, "Pix2Pix took too long to color the card.");
    if (!(generated instanceof HTMLImageElement)) throw new Error("Pix2Pix did not return an image.");
    const url = generated.currentSrc || generated.src;
    try {
      await withTimeout(generated.decode(), DECODE_LIMIT_MS, "The Pix2Pix result took too long to decode.");
      if (generated.naturalWidth !== MODEL_SIZE || generated.naturalHeight !== MODEL_SIZE) {
        throw new Error("Pix2Pix returned an image with unexpected dimensions.");
      }

      const crop = makeCanvas(width, height);
      if (hue) crop.context.filter = `hue-rotate(${hue}deg)`;
      crop.context.drawImage(generated, x, y, width, height, 0, 0, width, height);
      const result = new Image();
      result.alt = front.alt;
      result.src = crop.canvas.toDataURL("image/png");
      await withTimeout(result.decode(), DECODE_LIMIT_MS, "The colored card took too long to decode.");
      return result;
    } finally {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    }
  }

  async function colorize(front, hue = 0) {
    if (!(front instanceof HTMLImageElement)) throw new TypeError("Expected a card line drawing image.");
    const model = await preload();
    const result = transferQueue.then(() => transferCard(model, front, hue));
    transferQueue = result.catch(() => {});
    return result;
  }

  globalThis.TarotCardColorizer = Object.freeze({ preload, colorize });
})();
