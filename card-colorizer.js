(() => {
  const PALETTES = [
    { background: ["#07102b", "#16346c", "#4267ae"], ink: ["#a55813", "#edae41", "#fff0aa"] },
    { background: ["#280619", "#711c42", "#b45673"], ink: ["#aa783f", "#e9c38a", "#fff3dc"] },
    { background: ["#05231c", "#0d6246", "#46a482"], ink: ["#b63772", "#f283b8", "#ffdae8"] },
    { background: ["#1b0a31", "#54276d", "#9756a1"], ink: ["#759926", "#cae658", "#f9ffc1"] },
    { background: ["#111015", "#33313a", "#706b73"], ink: ["#b24d20", "#f6904c", "#ffdbb5"] },
    { background: ["#03252e", "#07586c", "#2ba3ac"], ink: ["#b84536", "#ff8f75", "#ffd4bd"] },
    { background: ["#30080b", "#8b1f22", "#c95343"], ink: ["#699fc9", "#bde0f3", "#f3fbff"] },
    { background: ["#19200b", "#465c23", "#899c4c"], ink: ["#9c449c", "#dc92da", "#ffe2f7"] }
  ];

  const MAX_CARD_SIDE = 850;

  function pickPalettes(count, randomInt) {
    const available = [...PALETTES];
    return Array.from({ length: count }, () => available.splice(randomInt(available.length), 1)[0]);
  }

  async function colorize(lineArt, palette) {
    const scale = Math.min(1, MAX_CARD_SIDE / Math.max(lineArt.naturalWidth, lineArt.naturalHeight));
    const canvas = document.createElement("canvas");
    const width = canvas.width = Math.round(lineArt.naturalWidth * scale);
    const height = canvas.height = Math.round(lineArt.naturalHeight * scale);
    const context = canvas.getContext("2d");

    context.fillStyle = "#fff";
    context.fillRect(0, 0, width, height);
    context.drawImage(lineArt, 0, 0, width, height);

    // Invert the grayscale artwork into an alpha mask so the original edges stay smooth.
    const mask = context.getImageData(0, 0, width, height);
    for (let index = 0; index < mask.data.length; index += 4) {
      mask.data[index + 3] = 255 - mask.data[index];
    }
    context.putImageData(mask, 0, 0);

    const ink = context.createLinearGradient(width * 0.14, 0, width * 0.86, height);
    ink.addColorStop(0, palette.ink[2]);
    ink.addColorStop(0.56, palette.ink[1]);
    ink.addColorStop(1, palette.ink[0]);
    context.globalCompositeOperation = "source-in";
    context.fillStyle = ink;
    context.fillRect(0, 0, width, height);

    const background = context.createRadialGradient(
      width * 0.36, height * 0.30, 0,
      width * 0.36, height * 0.30, height * 0.75
    );
    background.addColorStop(0, palette.background[2]);
    background.addColorStop(0.46, palette.background[1]);
    background.addColorStop(1, palette.background[0]);
    context.globalCompositeOperation = "destination-over";
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);

    const image = new Image();
    image.alt = lineArt.alt;
    image.src = canvas.toDataURL("image/png");
    await image.decode();
    return image;
  }

  globalThis.TarotCardColorizer = Object.freeze({ pickPalettes, colorize });
})();
