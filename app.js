const canvas = document.getElementById("artCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const pauseButton = document.getElementById("pauseButton");
const resetButton = document.getElementById("resetButton");
const titlePanel = document.querySelector(".title-panel");

const TAU = Math.PI * 2;
const STAGES = {
  drop: 850,
  grow: 3600,
  use: 2200,
  die: 1800,
  fall: 1300,
};

let width = 0;
let height = 0;
let dpr = 1;
let groundY = 0;
let lastTime = 0;
let autoTimer = 0;
let nextAutoPlant = 260;
let paused = false;
let pointerDown = false;
let lastDragPlantX = 0;
let pileHeight = 0;
let pileTarget = 0;
let plantedCount = 0;

let saplings = [];
let debris = [];
let dust = [];
let roots = [];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeInOutCubic(t) {
  t = clamp(t, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function random(min, max) {
  return min + Math.random() * (max - min);
}

function rgbaMix(start, end, t, alpha = 1) {
  return (
    "rgba(" +
    Math.round(lerp(start[0], end[0], t)) +
    ", " +
    Math.round(lerp(start[1], end[1], t)) +
    ", " +
    Math.round(lerp(start[2], end[2], t)) +
    ", " +
    alpha +
    ")"
  );
}

function worldPressure() {
  const pile = height > 0 ? pileHeight / (height * 0.78) : 0;
  const bodies = debris.length * 0.012;
  const living = saplings.reduce((sum, sapling) => {
    const maturity = clamp(sapling.age / (STAGES.grow + STAGES.use + STAGES.die), 0, 1);
    return sum + maturity * 0.012;
  }, 0);
  return clamp(pile + bodies + living, 0, 1);
}

function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.floor(width * dpr);
  canvas.height = Math.floor(height * dpr);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  groundY = height * 0.72;
  pileTarget = Math.max(pileTarget, debris.length * Math.max(1.2, width / 1500));
}

function makeRoot(x, y, scale, angle) {
  const segments = [];
  const count = Math.floor(random(3, 6));
  for (let i = 0; i < count; i += 1) {
    segments.push({
      angle: angle + random(-0.72, 0.72),
      length: random(20, 80) * scale,
      bend: random(-16, 18) * scale,
      alpha: random(0.08, 0.24),
    });
  }
  roots.push({ x, y, age: 0, life: random(6200, 9800), scale, segments });
}

function plantBottle(x, startY = groundY - 160) {
  const margin = width < 640 ? 32 : 52;
  const baseX = clamp(x, margin, width - margin);
  const baseY = groundY + random(-1.5, 1.5);
  const dropY = clamp(startY, 36, groundY - 88);
  const scale = random(0.78, 1.18) * clamp(width / 1120, 0.72, 1.15);
  const lean = random(-0.06, 0.06);
  const hueShift = random(-1, 1);
  const cracks = Array.from({ length: 16 }, () => ({
    x1: random(-0.38, 0.34),
    x2: random(-0.36, 0.38),
    y: random(0.12, 0.9),
    bend: random(-0.18, 0.18),
    length: random(10, 42) * scale,
    delay: random(0, 0.58),
  }));
  const shards = Array.from({ length: 26 }, () => {
    const vertices = Math.floor(random(3, 6));
    const size = random(5, 19) * scale;
    return {
      x: random(-0.44, 0.44),
      y: random(0.1, 0.9),
      size,
      driftX: random(-50, 50) * scale,
      driftY: random(20, 150) * scale,
      spin: random(-2.8, 2.8),
      delay: random(0, 0.72),
      alpha: random(0.42, 0.82),
      points: Array.from({ length: vertices }, (_, index) => {
        const angle = (index / vertices) * TAU + random(-0.28, 0.28);
        const radius = random(0.48, 1.08);
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      }),
      children: Array.from({ length: Math.floor(random(1, 4)) }, () => ({
        dx: random(-1.5, 1.5),
        dy: random(-1.3, 1.6),
        size: random(0.18, 0.42),
        delay: random(0.12, 0.42),
        spin: random(-1.8, 1.8),
      })),
    };
  });

  saplings.push({
    x: baseX,
    y: baseY,
    dropY,
    age: 0,
    scale,
    lean,
    hueShift,
    height: random(155, 235) * scale,
    width: random(30, 44) * scale,
    fallDir: Math.random() > 0.5 ? 1 : -1,
    seed: Math.random() * 1000,
    cracks,
    shards,
    done: false,
  });

  plantedCount += 1;
}

function makeDebrisFromSapling(sapling) {
  const layer = debris.length;
  const yNoise = random(-8, 18);
  const pileY = height - random(18, 42) - Math.pow(layer, 0.88) * Math.max(1.35, width / 1350) + yNoise;
  const fragments = sapling.shards.flatMap((shard) => {
    const targetX = shard.x * sapling.width + random(-86, 86) * sapling.scale;
    const targetY = random(-10, 34) * sapling.scale - Math.pow(Math.random(), 1.8) * 78 * sapling.scale;
    const main = {
      startX: shard.x * sapling.width,
      startY: -sapling.height * shard.y * random(0.3, 0.62),
      x: targetX,
      y: targetY,
      size: shard.size * random(0.58, 1.0),
      rotation: random(-2.8, 2.8),
      settle: random(0.72, 1.18),
      alpha: shard.alpha * random(0.56, 0.9),
      points: shard.points,
    };
    const chips = shard.children.map((child) => ({
      startX: main.startX + child.dx * shard.size * random(0.4, 0.9),
      startY: main.startY + child.dy * shard.size * random(0.4, 0.9),
      x: targetX + child.dx * shard.size * random(1.2, 2.8),
      y: targetY + child.dy * shard.size * random(0.8, 2.2) + random(-10, 14) * sapling.scale,
      size: shard.size * child.size * random(0.82, 1.35),
      rotation: random(-3.1, 3.1),
      settle: random(0.76, 1.28),
      alpha: shard.alpha * random(0.34, 0.66),
      points: shard.points,
    }));
    return [main, ...chips];
  });
  const item = {
    x: clamp(sapling.x + random(-34, 34), 18, width - 18),
    y: pileY,
    rotation: random(-0.32, 0.32),
    scale: sapling.scale * random(0.82, 1.02),
    width: sapling.width,
    length: sapling.height * random(0.48, 0.7),
    alpha: random(0.78, 0.96),
    tint: sapling.hueShift,
    age: 0,
    phase: random(0, TAU),
    fragments,
  };
  debris.push(item);
  pileTarget = clamp(
    pileTarget + random(8.5, 14.5) * clamp(width / 1000, 0.74, 1.15),
    0,
    height * 0.88,
  );

  for (let i = 0; i < 12; i += 1) {
    dust.push({
      x: item.x + random(-34, 34),
      y: groundY + random(-8, 18),
      vx: random(-0.018, 0.018),
      vy: random(-0.05, 0.025),
      radius: random(1.8, 5.2),
      age: 0,
      life: random(1000, 2100),
      alpha: random(0.09, 0.25),
    });
  }
}

function resetArtwork() {
  saplings = [];
  debris = [];
  dust = [];
  roots = [];
  pileHeight = 0;
  pileTarget = 0;
  plantedCount = 0;
  autoTimer = 0;
  nextAutoPlant = 220;

}

function drawBottleSilhouette(ctx, length, bottleWidth, alpha, tint = 0, capAtBase = false) {
  const shoulder = length * 0.18;
  const body = length * 0.74;
  const neckWidth = bottleWidth * 0.42;
  const capHeight = length * 0.055;

  ctx.save();
  if (capAtBase) {
    ctx.translate(0, -length);
    ctx.scale(1, -1);
  }
  ctx.globalAlpha *= alpha;

  const bodyGradient = ctx.createLinearGradient(-bottleWidth, -length, bottleWidth, 8);
  bodyGradient.addColorStop(0, `rgba(${184 + tint * 8}, ${226 + tint * 5}, 226, 0.38)`);
  bodyGradient.addColorStop(0.5, "rgba(224, 246, 238, 0.18)");
  bodyGradient.addColorStop(1, "rgba(83, 118, 111, 0.32)");

  ctx.beginPath();
  ctx.moveTo(-neckWidth / 2, -length + capHeight);
  ctx.lineTo(-neckWidth / 2, -length + shoulder * 0.55);
  ctx.bezierCurveTo(
    -bottleWidth * 0.56,
    -length + shoulder * 0.78,
    -bottleWidth * 0.62,
    -length + shoulder * 1.08,
    -bottleWidth * 0.55,
    -length + shoulder * 1.5,
  );
  ctx.lineTo(-bottleWidth * 0.5, -length + body);
  ctx.bezierCurveTo(-bottleWidth * 0.48, -6, bottleWidth * 0.48, -6, bottleWidth * 0.5, -length + body);
  ctx.lineTo(bottleWidth * 0.55, -length + shoulder * 1.5);
  ctx.bezierCurveTo(
    bottleWidth * 0.62,
    -length + shoulder * 1.08,
    bottleWidth * 0.56,
    -length + shoulder * 0.78,
    neckWidth / 2,
    -length + shoulder * 0.55,
  );
  ctx.lineTo(neckWidth / 2, -length + capHeight);
  ctx.closePath();
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  ctx.lineWidth = Math.max(1, bottleWidth * 0.055);
  ctx.strokeStyle = "rgba(236, 255, 247, 0.34)";
  ctx.stroke();

  ctx.fillStyle = "rgba(108, 204, 196, 0.26)";
  for (let i = 0; i < 3; i += 1) {
    const y = -length * (0.34 + i * 0.15);
    ctx.fillRect(-bottleWidth * 0.42, y, bottleWidth * 0.84, Math.max(1.5, bottleWidth * 0.05));
  }

  ctx.fillStyle = "rgba(226, 247, 239, 0.22)";
  ctx.fillRect(-bottleWidth * 0.16, -length * 0.9, bottleWidth * 0.12, length * 0.68);
  ctx.fillRect(bottleWidth * 0.16, -length * 0.77, bottleWidth * 0.08, length * 0.44);

  ctx.fillStyle = "rgba(100, 200, 186, 0.76)";
  ctx.fillRect(-neckWidth * 0.62, -length, neckWidth * 1.24, capHeight);

  ctx.restore();
}

function drawShardPolygon(points, size, fillStyle, strokeStyle, lineWidth = 1) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x * size, points[0].y * size);
  for (let i = 1; i < points.length; i += 1) {
    ctx.lineTo(points[i].x * size, points[i].y * size);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function drawSapling(sapling, time) {
  const stageAge = Math.max(0, sapling.age - STAGES.drop);
  const dropT = easeInOutCubic(sapling.age / STAGES.drop);
  const growEnd = STAGES.grow;
  const useEnd = growEnd + STAGES.use;
  const dieEnd = useEnd + STAGES.die;
  const fallEnd = dieEnd + STAGES.fall;
  const growT = easeOutCubic(stageAge / growEnd);
  const useT = clamp((stageAge - growEnd) / STAGES.use, 0, 1);
  const dieT = clamp((stageAge - useEnd) / STAGES.die, 0, 1);
  const sinkT = easeInOutCubic((stageAge - dieEnd) / STAGES.fall);

  if (stageAge > fallEnd && !sapling.done) {
    sapling.done = true;
    makeDebrisFromSapling(sapling);
  }

  const visibleHeight = sapling.height * lerp(0.76, 1.04, growT);
  const bottleWidth = sapling.width * lerp(0.86, 1.06, growT);
  const crackT = dropT >= 1 ? clamp((growT - 0.08) / 0.92 + useT * 0.24, 0, 1) : 0;
  const baseY = lerp(sapling.dropY, sapling.y, dropT) + sinkT * (height - groundY + pileHeight * 0.12) * 0.34;
  const wobble = Math.sin(time * 0.0014 + sapling.seed) * 0.022 * (1 - dieT) * dropT;
  const rotation = sapling.lean + wobble + sapling.fallDir * Math.sin(sinkT * Math.PI) * 0.08;
  const plasticAlpha = lerp(0.78, 0.24, crackT) * lerp(1, 0.48, dieT) * lerp(1, 0.24, sinkT);

  ctx.save();
  ctx.translate(sapling.x, baseY);
  ctx.rotate(rotation);

  if (dropT < 1) {
    ctx.save();
    ctx.globalAlpha = 0.24 * (1 - dropT);
    ctx.strokeStyle = "rgba(238, 255, 255, 0.42)";
    ctx.lineWidth = Math.max(1, sapling.scale * 1.2);
    ctx.beginPath();
    ctx.moveTo(0, -visibleHeight * 0.1);
    ctx.lineTo(0, -visibleHeight * 0.54);
    ctx.stroke();
    ctx.restore();
  }

  drawBottleSilhouette(ctx, visibleHeight, bottleWidth, plasticAlpha, sapling.hueShift, true);

  if (dropT >= 1) {
    const contactT = clamp(stageAge / 700, 0, 1);
    ctx.save();
    ctx.globalAlpha = contactT * lerp(0.28, 0.52, sinkT);
    ctx.strokeStyle = "rgba(38, 20, 24, 0.72)";
    ctx.lineWidth = Math.max(0.8, sapling.scale * 0.9);
    ctx.lineCap = "round";
    for (let i = 0; i < 7; i += 1) {
      const side = i % 2 === 0 ? 1 : -1;
      const wave = Math.sin(sapling.seed + i * 1.73);
      const spread = lerp(12, 50, i / 6) * sapling.scale;
      const startX = side * bottleWidth * (0.1 + Math.abs(wave) * 0.18);
      const endX = side * spread * (0.72 + Math.abs(Math.cos(sapling.seed + i)) * 0.36);
      const endY = (3 + Math.abs(Math.sin(sapling.seed * 0.7 + i)) * 8) * sapling.scale + sinkT * (8 + i * 1.8) * sapling.scale;
      ctx.beginPath();
      ctx.moveTo(startX, 0);
      ctx.lineTo((startX + endX) * 0.5, endY * 0.35);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }
    ctx.restore();
  }

  for (const crack of sapling.cracks) {
    const ready = easeOutCubic(clamp((crackT - crack.delay) / 0.5, 0, 1));
    if (ready <= 0.01) continue;
    const y = -visibleHeight * crack.y;
    const x1 = bottleWidth * crack.x1;
    const x2 = bottleWidth * crack.x2;
    const midX = (x1 + x2) * 0.5 + bottleWidth * crack.bend;
    const midY = y - crack.length * ready * 0.45;

    ctx.save();
    ctx.globalAlpha = ready * lerp(0.82, 0.5, dieT) * lerp(1, 0.36, sinkT);
    ctx.strokeStyle = dieT > 0.38 ? "rgba(10, 10, 11, 0.84)" : "rgba(238, 255, 255, 0.78)";
    ctx.lineWidth = Math.max(0.8, sapling.scale * lerp(0.9, 1.7, dieT));
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(midX, midY);
    ctx.lineTo(x2, y - crack.length * ready);
    ctx.stroke();
    ctx.restore();
  }

  for (const shard of sapling.shards) {
    const breakT = easeOutCubic(clamp((crackT - shard.delay) / 0.62, 0, 1));
    if (breakT <= 0.01) continue;
    const darkT = clamp(dieT + sinkT * 0.65, 0, 1);
    const localX = shard.x * bottleWidth + shard.driftX * breakT * lerp(0.18, 0.72, dieT + sinkT);
    const localY = -visibleHeight * shard.y + shard.driftY * breakT * lerp(0.08, 0.96, dieT + sinkT);
    const rotation = shard.spin * breakT + time * 0.00012 * shard.spin;
    const alpha = shard.alpha * breakT * lerp(0.92, 0.46, sinkT);
    const fill = rgbaMix([196, 233, 234], [14, 12, 13], darkT, alpha * 0.74);
    const stroke = rgbaMix([238, 255, 255], [76, 37, 43], darkT, alpha * 0.72);

    ctx.save();
    ctx.translate(localX, localY);
    ctx.rotate(rotation);
    drawShardPolygon(shard.points, shard.size * lerp(0.68, 1.18, breakT), fill, stroke, Math.max(0.7, sapling.scale * 0.72));

    for (const child of shard.children) {
      const childT = easeOutCubic(clamp((breakT - child.delay) / 0.58, 0, 1));
      if (childT <= 0.01) continue;
      ctx.save();
      ctx.translate(child.dx * shard.size * childT, child.dy * shard.size * childT + shard.size * 0.46 * childT * dieT);
      ctx.rotate(child.spin * childT);
      drawShardPolygon(
        shard.points,
        shard.size * child.size,
        rgbaMix([215, 244, 244], [9, 8, 9], darkT, alpha * 0.44 * childT),
        rgbaMix([238, 255, 255], [91, 43, 48], darkT, alpha * 0.42 * childT),
        Math.max(0.5, sapling.scale * 0.38),
      );
      ctx.restore();
    }

    ctx.restore();
  }

  ctx.restore();
}

function drawSettledShard(size, phase, alpha = 1) {
  const points = [
    { x: -0.86, y: -0.28 },
    { x: -0.22, y: -0.82 },
    { x: 0.78, y: -0.48 },
    { x: 0.52, y: 0.38 },
    { x: -0.36, y: 0.78 },
  ];
  ctx.save();
  ctx.rotate(phase);
  drawShardPolygon(
    points,
    size,
    "rgba(10, 8, 9, " + 0.72 * alpha + ")",
    "rgba(86, 39, 45, " + 0.48 * alpha + ")",
    Math.max(0.6, size * 0.06),
  );

  ctx.globalAlpha *= 0.34 * alpha;
  ctx.strokeStyle = "rgba(222, 239, 235, 0.24)";
  ctx.lineWidth = Math.max(0.5, size * 0.035);
  ctx.beginPath();
  ctx.moveTo(-size * 0.54, -size * 0.12);
  ctx.lineTo(size * 0.42, size * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawDebrisItem(item, index, time) {
  const sink = pileHeight * 0.34;
  const drift = Math.sin(time * 0.00038 + item.phase) * 0.8;
  const y = item.y - Math.min(sink, index * 3.4) + Math.min(18, item.age * 0.006);
  const burial = clamp(index / Math.max(1, debris.length), 0, 1);

  ctx.save();
  ctx.translate(item.x + drift, y);
  ctx.rotate(item.rotation + Math.sin(time * 0.0002 + item.phase) * 0.008);

  for (const fragment of item.fragments || []) {
    const settle = easeOutCubic(clamp((item.age / 1800) * fragment.settle, 0, 1));
    const tremor = (1 - settle) * Math.sin(time * 0.0012 + item.phase + fragment.rotation) * 3.2;
    const fx = lerp(fragment.startX, fragment.x, settle) + tremor;
    const fy = lerp(fragment.startY, fragment.y, settle) + Math.sin(item.phase + fragment.x * 0.03) * 2.2 * settle;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(fragment.rotation + item.phase * 0.08 + (1 - settle) * Math.sin(time * 0.001 + fragment.x) * 0.18);
    const alpha = fragment.alpha * item.alpha * lerp(0.9, 0.52, burial);
    drawShardPolygon(
      fragment.points,
      fragment.size * lerp(1.18, 0.86, settle),
      "rgba(12, 10, 11, " + 0.76 * alpha + ")",
      "rgba(85, 36, 43, " + 0.54 * alpha + ")",
      Math.max(0.5, fragment.size * 0.06),
    );
    ctx.restore();
  }

  ctx.restore();
}

function drawRoots(dt) {
  for (let i = roots.length - 1; i >= 0; i -= 1) {
    const fracture = roots[i];
    fracture.age += dt;
    if (fracture.age > fracture.life) {
      roots.splice(i, 1);
      continue;
    }

    const t = clamp(fracture.age / 1600, 0, 1);
    const fade = clamp(1 - (fracture.age - fracture.life * 0.72) / (fracture.life * 0.28), 0, 1);
    ctx.save();
    ctx.translate(fracture.x, fracture.y);
    ctx.lineCap = "round";
    for (const segment of fracture.segments) {
      const length = segment.length * 0.64 * easeOutCubic(t);
      ctx.strokeStyle = "rgba(58, 45, 37, " + segment.alpha * 1.4 * fade + ")";
      ctx.lineWidth = Math.max(0.7, fracture.scale * 1.05 * fade);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(
        Math.cos(segment.angle) * length * 0.48 + segment.bend * 0.55,
        Math.sin(segment.angle) * length * 0.35,
        Math.cos(segment.angle) * length,
        Math.sin(segment.angle) * length,
      );
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawDust(dt) {
  for (let i = dust.length - 1; i >= 0; i -= 1) {
    const mote = dust[i];
    mote.age += dt;
    mote.x += mote.vx * dt;
    mote.y += mote.vy * dt;
    if (mote.age > mote.life) {
      dust.splice(i, 1);
      continue;
    }
    const t = mote.age / mote.life;
    ctx.globalAlpha = mote.alpha * Math.sin(t * Math.PI);
    ctx.fillStyle = "rgba(86, 45, 47, 1)";
    ctx.beginPath();
    ctx.arc(mote.x, mote.y, mote.radius * (1 + t * 1.6), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBackground(time) {
  const pressure = worldPressure();
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, rgbaMix([121, 207, 244], [7, 19, 20], pressure, 1));
  sky.addColorStop(0.42, rgbaMix([172, 222, 206], [16, 38, 34], pressure, 1));
  sky.addColorStop(0.72, rgbaMix([244, 210, 119], [32, 40, 31], pressure, 1));
  sky.addColorStop(1, rgbaMix([99, 139, 82], [18, 20, 19], pressure, 1));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const sunX = width * 0.78;
  const sunY = height * 0.17;
  const sunRadius = Math.min(width, height) * lerp(0.12, 0.07, pressure);
  const sunAlpha = Math.max(0, 1 - pressure * 1.25);
  const sun = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunRadius);
  sun.addColorStop(0, "rgba(255, 249, 184, " + 0.92 * sunAlpha + ")");
  sun.addColorStop(0.36, "rgba(255, 219, 103, " + 0.42 * sunAlpha + ")");
  sun.addColorStop(1, "rgba(255, 219, 103, 0)");
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunRadius, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = lerp(0.16, 0.46, pressure);
  for (let i = 0; i < 54; i += 1) {
    const x = ((i * 197 + time * lerp(0.012, 0.004, pressure)) % (width + 150)) - 75;
    const y = (Math.sin(i * 9.31) * 0.5 + 0.5) * height * 0.5 + 24;
    const radius = lerp(0.8, 2.3, pressure) + (i % 5) * 0.24;
    ctx.fillStyle = i % 3 === 0 ? "rgba(68, 83, 78, 0.72)" : "rgba(235, 245, 221, 0.58)";
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  const earth = ctx.createLinearGradient(0, groundY - 18, 0, height);
  earth.addColorStop(0, rgbaMix([104, 157, 71], [63, 81, 48], pressure, 0.62));
  earth.addColorStop(0.35, rgbaMix([81, 106, 60], [53, 55, 42], pressure, 0.9));
  earth.addColorStop(1, rgbaMix([39, 36, 27], [21, 20, 19], pressure, 1));
  ctx.fillStyle = earth;
  ctx.beginPath();
  ctx.moveTo(0, groundY + Math.sin(time * 0.0005) * 4);
  for (let x = 0; x <= width + 20; x += 40) {
    const y =
      groundY +
      Math.sin(x * 0.017 + time * 0.00045) * 6 +
      Math.sin(x * 0.041 + 2.4) * 3;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
}

function drawPile(time) {
  const coverTop = height - pileHeight;
  const moundTop = Math.min(height, coverTop + 42);

  ctx.save();
  ctx.globalAlpha = clamp(pileHeight / (height * 0.7), 0, 0.72);
  const haze = ctx.createLinearGradient(0, coverTop - 120, 0, height);
  haze.addColorStop(0, "rgba(12, 8, 8, 0)");
  haze.addColorStop(0.45, "rgba(54, 25, 28, 0.28)");
  haze.addColorStop(1, "rgba(5, 5, 6, 0.88)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, coverTop - 140, width, height - coverTop + 160);
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, height);
  for (let x = 0; x <= width + 30; x += 30) {
    const y =
      moundTop +
      Math.sin(x * 0.015 + time * 0.0008) * 12 +
      Math.sin(x * 0.047 + time * 0.0003) * 7;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.closePath();
  const mound = ctx.createLinearGradient(0, coverTop, 0, height);
  mound.addColorStop(0, "rgba(74, 43, 45, 0.42)");
  mound.addColorStop(0.36, "rgba(31, 24, 25, 0.84)");
  mound.addColorStop(1, "rgba(4, 4, 5, 0.98)");
  ctx.fillStyle = mound;
  ctx.fill();
  ctx.restore();

  const visibleItems = Math.min(debris.length, 170);
  for (let i = 0; i < visibleItems; i += 1) {
    const item = debris[i];
    drawDebrisItem(item, i, time);
  }

  if (pileHeight > height * 0.52) {
    const t = clamp((pileHeight - height * 0.52) / (height * 0.34), 0, 1);
    ctx.save();
    ctx.globalAlpha = t * 0.78;
    ctx.fillStyle = "rgba(8, 7, 7, 0.86)";
    const rows = Math.floor(lerp(3, 13, t));
    for (let row = 0; row < rows; row += 1) {
      const y = height - pileHeight + row * 31 + Math.sin(time * 0.0005 + row * 1.7) * 5;
      for (let x = -100; x < width + 120; x += 72) {
        const wobble = Math.sin(x * 0.019 + row * 2.13) * 24;
        const lift = Math.cos(x * 0.014 + row) * 10;
        const size = lerp(14, 36, t) * (0.76 + Math.abs(Math.sin(x * 0.031 + row)) * 0.58);
        ctx.save();
        ctx.translate(x + ((row * 37) % 72) + wobble, y + lift);
        ctx.rotate(Math.sin(x * 0.03 + row) * 1.4);
        drawSettledShard(size, x * 0.017 + row, 0.58 + t * 0.28);
        ctx.restore();
      }
    }
    ctx.restore();
  }
}

function update(dt, time) {
  if (paused) return;


  for (const sapling of saplings) {
    sapling.age += dt;
  }
  saplings = saplings.filter((sapling) => !sapling.done);

  for (const item of debris) {
    item.age += dt;
  }

  pileHeight = lerp(pileHeight, pileTarget, 0.018);
  drawFrame(dt, time);
}

function drawFrame(dt, time) {
  drawBackground(time);
  drawDust(dt);

  saplings.sort((a, b) => a.y - b.y);
  for (const sapling of saplings) {
    drawSapling(sapling, time);
  }

  drawPile(time);

  const pressure = clamp(pileHeight / (height * 0.82), 0, 1);
  if (pressure > 0.08) {
    ctx.save();
    ctx.globalAlpha = pressure * 0.58;
    ctx.fillStyle = "#050707";
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  const titleCover = clamp((worldPressure() - 0.56) / 0.26, 0, 1);
  if (titlePanel) {
    titlePanel.style.opacity = String(1 - titleCover);
    titlePanel.style.filter = `blur(-epx)`;
  }
}

function animate(time) {
  const dt = Math.min(48, time - lastTime || 16.67);
  lastTime = time;

  if (paused) {
    drawFrame(0, time);
  } else {
    update(dt, time);
  }

  requestAnimationFrame(animate);
}

function pointerToCanvas(event) {
  const rect = canvas.getBoundingClientRect();
  const point = event.touches ? event.touches[0] : event;
  return {
    x: point.clientX - rect.left,
    y: point.clientY - rect.top,
  };
}

function handlePointerStart(event) {
  pointerDown = true;
  const point = pointerToCanvas(event);
  lastDragPlantX = point.x;
  plantBottle(point.x, point.y);
}

function handlePointerMove(event) {
  if (!pointerDown) return;
  const point = pointerToCanvas(event);
  if (Math.abs(point.x - lastDragPlantX) > 58) {
    lastDragPlantX = point.x;
    plantBottle(point.x, point.y);
  }
}

function handlePointerEnd() {
  pointerDown = false;
}

function togglePause() {
  paused = !paused;
  pauseButton.classList.toggle("is-paused", paused);
  pauseButton.setAttribute("aria-label", paused ? "Play" : "Pause");
}

window.addEventListener("resize", resize);
canvas.addEventListener("pointerdown", handlePointerStart);
canvas.addEventListener("pointermove", handlePointerMove);
window.addEventListener("pointerup", handlePointerEnd);
window.addEventListener("pointercancel", handlePointerEnd);
pauseButton.addEventListener("click", togglePause);
resetButton.addEventListener("click", resetArtwork);

resize();
resetArtwork();
requestAnimationFrame(animate);
