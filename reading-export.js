(() => {
  "use strict";

  const dialog = document.querySelector("#take-reading-dialog");
  const message = document.querySelector("#take-reading-message");
  const link = document.querySelector("#take-reading-link");
  const qr = document.querySelector("#take-reading-qr");
  const download = document.querySelector("#take-reading-download");
  const exhibit = Boolean(document.querySelector('meta[name="exhibit-sharing"]'));
  const titleFont = "600 58px system-ui, sans-serif";
  const headingFont = "600 34px system-ui, sans-serif";
  const bodyFont = "28px system-ui, sans-serif";
  let pending;
  let imageUrl;

  function wrap(context, value, width, font) {
    context.font = font;
    const lines = [];
    let line = "";
    for (const token of value.match(/\S+\s*/gu) ?? []) {
      if (line && context.measureText((line + token).trimEnd()).width > width) {
        lines.push(line.trimEnd());
        line = "";
      }
      if (context.measureText(token.trimEnd()).width <= width) {
        line += token;
        continue;
      }
      for (const character of token) {
        if (line && context.measureText(line + character).width > width) {
          lines.push(line.trimEnd());
          line = "";
        }
        line += character;
      }
    }
    if (line.trim()) lines.push(line.trimEnd());
    return lines;
  }

  async function makePoster({ question, cards, nextStep, symbol }) {
    const images = await Promise.all(cards.map(async ({ source }) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      return image;
    }));
    const canvas = document.createElement("canvas");
    canvas.width = 1100;
    const context = canvas.getContext("2d");
    const questionLines = wrap(context, question, 805, bodyFont);
    const rows = cards.map((card, index) => {
      const headline = wrap(context, card.headline, 690, headingFont);
      const body = wrap(context, card.body, 690, bodyFont);
      const height = Math.max(352, 144 + headline.length * 42 + body.length * 39);
      return { ...card, image: images[index], headline, body, height };
    });
    const nextLines = wrap(context, nextStep, 936, bodyFont);
    const cardsTop = question ? 194 + questionLines.length * 39 : 164;
    const nextTop = cardsTop + rows.reduce((height, row) => height + row.height + 26, 0);
    canvas.height = nextTop + 144 + nextLines.length * 39;

    const write = (lines, x, y, font, color, lineHeight) => {
      context.font = font;
      context.fillStyle = color;
      lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
    };
    const panel = (x, y, width, height, fill, border) => {
      context.beginPath();
      context.roundRect(x, y, width, height, 14);
      context.fillStyle = fill;
      context.fill();
      context.strokeStyle = border;
      context.stroke();
    };

    const ground = context.createLinearGradient(0, 0, canvas.width, canvas.height);
    ground.addColorStop(0, "#271d39");
    ground.addColorStop(1, "#120e1e");
    context.fillStyle = ground;
    context.fillRect(0, 0, canvas.width, canvas.height);
    write(["Reveal Your Fate"], 58, 103, titleFont, "#f5eeff", 68);
    if (symbol) {
      panel(926, 47, 111, 111, "#e5d6f7", "#f2e6ff");
      context.drawImage(symbol, 936, 57, 91, 91);
    }
    if (question) {
      write(["Your question"], 58, 156, "600 21px system-ui, sans-serif", "#cbb8e6", 29);
      write(questionLines, 58, 193, bodyFont, "#f5eeff", 39);
    }

    let y = cardsTop;
    for (const row of rows) {
      panel(57, y, 986, row.height, "#271f37", "#695282");
      context.save();
      context.translate(164, y + row.height / 2);
      if (row.orientation === "reversed") context.rotate(Math.PI);
      context.drawImage(row.image, -90, -152, 180, 304);
      context.restore();
      write([row.name], 295, y + 61, "650 39px system-ui, sans-serif", "#f5eeff", 48);
      const orientation = row.orientation === "reversed" ? "Reversed" : "Upright";
      write([orientation], 296, y + 98, "24px system-ui, sans-serif", "#d3bdec", 32);
      write(row.headline, 295, y + 153, headingFont, "#e3ccff", 42);
      write(row.body, 295, y + 157 + row.headline.length * 42, bodyFont, "#eee6f7", 39);
      y += row.height + 26;
    }
    panel(57, nextTop, 986, 98 + nextLines.length * 39, "#332448", "#9578b4");
    write(["Next step"], 82, nextTop + 54, headingFont, "#f5eeff", 42);
    write(nextLines, 82, nextTop + 100, bodyFont, "#eee6f7", 39);

    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not create the reading image."));
      }, "image/png");
    });
  }

  async function open(result) {
    if (dialog.open) return;
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const request = new AbortController();
    pending = request;
    link.hidden = true;
    download.hidden = true;
    message.textContent = "Preparing your image…";
    dialog.showModal();
    try {
      const blob = await makePoster(result);
      if (request.signal.aborted) return;
      imageUrl = URL.createObjectURL(blob);
      download.href = imageUrl;
      download.hidden = false;
      message.textContent = "Your reading is ready to download.";
      if (!exhibit) return;

      message.textContent = "Preparing your QR code…";
      const response = await fetch("./api/readings", { method: "POST", body: blob, signal: request.signal });
      if (!response.ok) throw new Error("Could not make a QR code.");
      const { url, code } = await response.json();
      if (request.signal.aborted) return;
      link.href = url;
      qr.src = code;
      link.hidden = false;
      message.textContent = "Scan with a phone connected to the same Wi-Fi as this computer.";
    } catch (error) {
      if (request.signal.aborted) return;
      console.warn("Could not complete the reading export", error);
      message.textContent = download.hidden
        ? "Could not make the image. Close this window and try again."
        : "Could not make a QR code. You can still download the image here.";
    }
  }

  dialog.addEventListener("close", () => pending?.abort());
  globalThis.TarotReadingExport = Object.freeze({ open });
})();
