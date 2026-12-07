(() => {
  'use strict';

  const TAU = 2 * Math.PI;
  const keyLight = [-0.47, -0.40, 0.79];
  const rimLight = [0.81, 0.17, 0.56];
  const whiteReflection = [-0.25, -0.20, 0.95];
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const dot = (left, right) => left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
  const subtract = (left, right) => [left[0] - right[0], left[1] - right[1], left[2] - right[2]];

  function makeMesh(sideCount, depth, profile, bevelRings) {
    const vertices = [];
    const faces = [];
    const rings = profile.map(([y, radius]) => {
      if (radius === 0) return [vertices.push([0, y, 0]) - 1];
      return Array.from({ length: sideCount }, (_, side) => {
        const angle = side * TAU / sideCount + Math.PI / sideCount;
        return vertices.push([radius * Math.cos(angle), y, depth * radius * Math.sin(angle)]) - 1;
      });
    });

    function addFace(indices, ring, side, bevel = false) {
      const [a, b, c] = indices.map((index) => vertices[index]);
      const u = subtract(b, a);
      const v = subtract(c, a);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...normal);
      faces.push({ indices, normal: normal.map((axis) => axis / length), ring, side, bevel });
    }

    for (let ring = 0; ring < rings.length - 1; ring++) {
      const upper = rings[ring];
      const lower = rings[ring + 1];
      for (let side = 0; side < sideCount; side++) {
        const next = (side + 1) % sideCount;
        if (upper.length === 1) {
          addFace([upper[0], lower[side], lower[next]], ring, side);
        } else if (lower.length === 1) {
          addFace([upper[side], lower[0], upper[next]], ring, side);
        } else if (bevelRings.includes(ring)) {
          addFace([upper[side], lower[side], upper[next]], ring, side);
          addFace([upper[next], lower[side], lower[next]], ring, side, true);
        } else {
          addFace([upper[side], lower[side], lower[next], upper[next]], ring, side);
        }
      }
    }
    return { vertices, faces };
  }

  const meshes = [
    makeMesh(8, 0.81, [[-.50, 0], [-.43, .074], [-.27, .164], [.28, .144], [.40, .071], [.50, 0]], [1, 3]),
    makeMesh(10, 0.78, [[-.50, 0], [-.36, .067], [-.13, .166], [.08, .231], [.27, .204], [.42, .116], [.50, 0]], [2, 4]),
    makeMesh(8, 0.83, [[-.50, 0], [-.31, .092], [-.11, .239], [.01, .263], [.17, .170], [.50, 0]], [2]),
  ];

  function rotateY([x, y, z], cosine, sine) {
    return [x * cosine + z * sine, y, z * cosine - x * sine];
  }

  function silhouetteOf(points) {
    const ordered = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    function halfHull(sequence) {
      const half = [];
      for (const point of sequence) {
        while (half.length > 1 && turn(half.at(-2), half.at(-1), point) <= 0) half.pop();
        half.push(point);
      }
      half.pop();
      return half;
    }
    return halfHull(ordered).concat(halfHull(ordered.reverse()));
  }

  function trace(ctx, polygon) {
    ctx.beginPath();
    ctx.moveTo(polygon[0][0], polygon[0][1]);
    for (const [x, y] of polygon.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
  }

  function glassColor(hue, saturation, lightness, alpha) {
    return `hsla(${hue}, ${saturation}%, ${lightness}%, ${clamp(alpha)})`;
  }

  function faceColor(hue, { side, ring, bevel }, normal) {
    const spectralHues = [205, 259, 296, 230, 279];
    const spectral = spectralHues[(side * 3 + ring + Number(bevel)) % spectralHues.length];
    const spectralAngle = bevel ? .86 : .19 + .42 * clamp(dot(normal, rimLight));
    const hueDelta = ((spectral - hue + 540) % 360) - 180;
    return hue + hueDelta * spectralAngle;
  }

  function paintFacet(ctx, face, hue, size, intensity) {
    const { polygon, normal, light, sheen } = face;
    const lightHue = faceColor(hue, face, normal);
    const reflected = clamp(dot(normal, rimLight));
    const bandStrength = clamp(light * .72 + reflected * .42);
    const tip = polygon[0];
    const lower = polygon[1];
    const gradient = ctx.createLinearGradient(tip[0] - .055, tip[1] - .05, lower[0] + .08, lower[1] + .09);

    gradient.addColorStop(0, glassColor(lightHue, 60, 88 + light * 9, .16 + light * .40 + sheen * .17));
    gradient.addColorStop(.28, glassColor(lightHue, 58, 66 + light * 20, .13 + bandStrength * .29));
    gradient.addColorStop(.61, glassColor(lightHue + 13, 56, 18 + bandStrength * 37, .18 + (1 - light) * .29));
    gradient.addColorStop(1, glassColor(lightHue - 10, 62, 62 + reflected * 26, .12 + reflected * .36 + sheen * .22));

    trace(ctx, polygon);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = glassColor(lightHue + 5, 52, 73 + light * 16, .12 + light * .22 + sheen * .23);
    ctx.lineWidth = Math.min(.018, .58 / size);
    ctx.stroke();

    if (sheen > .34) {
      ctx.save();
      ctx.clip();
      const shine = ctx.createLinearGradient(tip[0] - .07, tip[1] + .025, tip[0] + .11, tip[1] + .13);
      shine.addColorStop(0, 'rgba(237, 231, 255, 0)');
      shine.addColorStop(.49, `rgba(241, 238, 255, ${sheen * (.42 + intensity * .5)})`);
      shine.addColorStop(.63, glassColor(lightHue, 87, 85, sheen * .39));
      shine.addColorStop(1, 'rgba(226, 237, 255, 0)');
      ctx.fillStyle = shine;
      ctx.fillRect(-.28, -.51, .56, 1.02);
      ctx.restore();
    }
  }

  function drawGem(ctx, size, type, yaw = 0, hue = 214, intensity = 0) {
    if (!Number.isFinite(size) || size <= 0) return;
    const mesh = meshes[type] || meshes[0];
    const cosine = Math.cos(yaw);
    const sine = Math.sin(yaw);
    const lightIntensity = clamp(intensity);
    const projected = mesh.vertices.map((vertex) => {
      const [x, y, z] = rotateY(vertex, cosine, sine);
      const perspective = 2.7 / (2.7 - z);
      return [x * perspective, y * perspective, z];
    });
    const silhouette = silhouetteOf(projected);
    const facets = mesh.faces.map((face) => {
      const normal = rotateY(face.normal, cosine, sine);
      const polygon = face.indices.map((index) => projected[index]);
      return {
        ...face,
        polygon,
        normal,
        depth: polygon.reduce((sum, point) => sum + point[2], 0) / polygon.length,
        light: clamp(dot(normal, keyLight)),
        sheen: Math.pow(clamp(dot(normal, whiteReflection)), 13),
      };
    }).sort((a, b) => a.depth - b.depth);

    ctx.save();
    ctx.scale(size, size);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    trace(ctx, silhouette);

    const glass = ctx.createLinearGradient(-.24, -.46, .20, .45);
    const thickness = .19 * clamp((size - 99) / 80);
    glass.addColorStop(0, glassColor(hue + 15, 63, 82, .51 + thickness));
    glass.addColorStop(.21, glassColor(hue - 14, 50, 38, .58 + thickness));
    glass.addColorStop(.54, glassColor(hue + 23, 60, 26, .52 + thickness));
    glass.addColorStop(.79, glassColor(hue - 23, 66, 57, .53 + thickness));
    glass.addColorStop(1, glassColor(hue + 9, 67, 83, .59 + thickness));
    ctx.fillStyle = glass;
    ctx.fill();

    ctx.save();
    ctx.clip();
    for (const facet of facets) {
      if (facet.normal[2] >= 0) continue;
      trace(ctx, facet.polygon);
      ctx.strokeStyle = glassColor(faceColor(hue, facet, facet.normal), 68, 86, .045 + facet.light * .055);
      ctx.lineWidth = Math.min(.014, .45 / size);
      ctx.stroke();
    }
    for (const facet of facets) {
      if (facet.normal[2] > -.012) paintFacet(ctx, facet, hue, size, lightIntensity);
    }
    ctx.restore();

    trace(ctx, silhouette);
    const edge = ctx.createLinearGradient(-.18, -.43, .23, .37);
    edge.addColorStop(0, 'rgba(240, 237, 255, .92)');
    edge.addColorStop(.36, glassColor(hue - 15, 72, 87, .81));
    edge.addColorStop(.60, glassColor(hue + 25, 52, 79, .67));
    edge.addColorStop(.81, glassColor(hue - 23, 63, 91, .91));
    edge.addColorStop(1, 'rgba(229, 214, 255, .76)');
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.min(.029, (.85 + .19 * lightIntensity) / size);
    ctx.shadowColor = glassColor(hue, 80, 83, .61);
    ctx.shadowBlur = Math.min(7, size * .055) * (.62 + lightIntensity * .65);
    ctx.stroke();
    ctx.shadowBlur = 0;

    const brightest = facets.reduce((best, facet) => facet.sheen > best.sheen ? facet : best);
    if (brightest.sheen > .41) {
      const points = brightest.polygon;
      const a = points[0];
      const b = points[1];
      const lightLine = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      lightLine.addColorStop(0, 'rgba(239, 235, 255, 0)');
      lightLine.addColorStop(.35, `rgba(246, 243, 255, ${.39 + lightIntensity * .48})`);
      lightLine.addColorStop(.83, glassColor(hue - 18, 71, 88, .45));
      lightLine.addColorStop(1, glassColor(hue - 18, 71, 88, 0));
      ctx.strokeStyle = lightLine;
      ctx.lineWidth = Math.min(.016, (1 + .25 * lightIntensity) / size);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();

      if (size > 58 && lightIntensity > .53) {
        const strength = ((lightIntensity - .53) / .47) * brightest.sheen;
        paintGlint(ctx, a[0] * .65 + b[0] * .35, a[1] * .65 + b[1] * .35, hue, strength);
      }
    }
    ctx.restore();
  }

  function paintGlint(ctx, x, y, hue, strength) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, .093);
    glow.addColorStop(0, `rgba(246, 241, 255, ${strength * .94})`);
    glow.addColorStop(.23, glassColor(hue + 28, 84, 87, strength * .39));
    glow.addColorStop(.59, glassColor(hue - 23, 81, 75, strength * .19));
    glow.addColorStop(1, glassColor(hue, 81, 80, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(x - .094, y - .094, .188, .188);
    ctx.fillStyle = `rgba(250, 246, 255, ${strength * .92})`;
    ctx.beginPath();
    ctx.moveTo(x, y - .064);
    ctx.lineTo(x + .009, y - .01);
    ctx.lineTo(x + .047, y);
    ctx.lineTo(x + .009, y + .009);
    ctx.lineTo(x, y + .064);
    ctx.lineTo(x - .009, y + .01);
    ctx.lineTo(x - .047, y);
    ctx.lineTo(x - .009, y - .009);
    ctx.fill();
  }

  function drawBead(ctx, radius, hue = 213, phase = 0) {
    if (!Number.isFinite(radius) || radius <= 0) return;
    const gleam = .62 + .26 * Math.cos(phase);
    const pearl = ctx.createRadialGradient(-radius * .34, -radius * .42, radius * .035, 0, 0, radius);
    pearl.addColorStop(0, `rgba(244, 240, 255, ${gleam + .10})`);
    pearl.addColorStop(.19, glassColor(hue - 25, 51, 88, .86));
    pearl.addColorStop(.44, glassColor(hue - 4, 61, 58, .62));
    pearl.addColorStop(.76, glassColor(hue + 24, 58, 29, .66));
    pearl.addColorStop(1, glassColor(hue + 2, 72, 81, .92));
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fillStyle = pearl;
    ctx.fill();
    ctx.lineWidth = Math.min(.66, radius * .33);
    ctx.strokeStyle = 'rgba(231, 219, 252, .56)';
    ctx.stroke();
    ctx.restore();
  }

  globalThis.TarotCrystalArt = Object.freeze({ drawGem, drawBead });
})();
