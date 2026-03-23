const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const gameFrame = document.getElementById("gameFrame");
const startOverlay = document.getElementById("startOverlay");
const difficultySelect = document.getElementById("difficulty");
const startButton = document.getElementById("startButton");
const messageOverlay = document.getElementById("messageOverlay");

const MAP = [
  "111111111111",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "100000000001",
  "111111111111"
];

const TAU = Math.PI * 2;
const FOV = Math.PI / 3;
const HALF_FOV = FOV / 2;
const MAX_DEPTH = 20;
const MOVE_SPEED = 2.6;
const TURN_SPEED = 2.4;
const PLAYER_RADIUS = 0.18;

const keys = {
  ArrowUp: false,
  ArrowDown: false,
  ArrowLeft: false,
  ArrowRight: false
};

const state = {
  running: false,
  lastTime: 0,
  difficulty: 3,
  round: 1,
  roundBannerTimer: 0,
  roundBannerText: "ROUND 1",
  muzzleFlash: 0,
  overlayTimeoutId: null,
  player: {
    x: 1.5,
    y: 1.5,
    angle: 0,
    health: 100,
    shotCooldown: 0,
    lastHitTimer: 0,
    rapidFireTimer: 0,
    shieldTimer: 0,
    speedTimer: 0
  },
  enemies: [],
  wallDistances: [],
  projectiles: [],
  powerUps: []
};

const spawnPoints = [
  { x: 8.7, y: 5.5 },
  { x: 8.7, y: 3.3 },
  { x: 8.7, y: 7.7 },
  { x: 6.8, y: 2.4 },
  { x: 6.8, y: 8.6 },
  { x: 9.5, y: 5.5 }
];

function createEnemy(index) {
  const point = spawnPoints[index % spawnPoints.length];
  const offsetBand = Math.floor(index / spawnPoints.length) * 0.2;
  return {
    id: `${index}-${performance.now()}`,
    x: point.x - offsetBand,
    y: point.y,
    angle: Math.PI,
    health: 100,
    shotCooldown: 0.45 + Math.random() * 0.35,
    fireLockTimer: 3,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeTimer: 0.5 + Math.random() * 1.2
  };
}

function createPowerUp(type, x, y) {
  return {
    id: `${type}-${x}-${y}-${performance.now()}`,
    type,
    x,
    y,
    pulse: Math.random() * TAU
  };
}

function getRoundPowerUp(round) {
  const cycle = ["rapid", "shield", "surge"];
  return cycle[(round - 1) % cycle.length];
}

function spawnRoundPowerUp(round) {
  const type = getRoundPowerUp(round);
  const x = Math.min(9.2, 4.8 + (round % 3) * 0.9);
  const y = 5.5 + ((round % 2 === 0) ? 1.15 : -1.15);
  state.powerUps = [createPowerUp(type, x, y)];
}

function resetPlayer() {
  state.player.x = 3.1;
  state.player.y = 5.5;
  state.player.angle = 0;
  state.player.health = 100;
  state.player.shotCooldown = 0;
  state.player.lastHitTimer = 0;
  state.player.rapidFireTimer = 0;
  state.player.shieldTimer = 0;
  state.player.speedTimer = 0;
  state.roundBannerTimer = 0;
  state.roundBannerText = "ROUND 1";
  state.muzzleFlash = 0;
  state.projectiles = [];
  state.powerUps = [];
}

function spawnRound(round) {
  state.enemies = Array.from({ length: round }, (_, index) => createEnemy(index));
  spawnRoundPowerUp(round);
}

function setOverlay(title, body, kicker = "Arena offline", hidden = false) {
  if (hidden && state.overlayTimeoutId) {
    window.clearTimeout(state.overlayTimeoutId);
    state.overlayTimeoutId = null;
  }

  const card = messageOverlay.querySelector(".message-card");
  card.querySelector(".message-kicker").textContent = kicker;
  card.querySelector("h2").textContent = title;
  card.querySelector("p").textContent = body;
  messageOverlay.classList.toggle("hidden", hidden);
}

function setStartOverlay(hidden) {
  startOverlay.classList.toggle("hidden", hidden);
}

async function enterFullscreen() {
  if (document.fullscreenElement || !gameFrame.requestFullscreen) {
    return;
  }

  try {
    await gameFrame.requestFullscreen();
  } catch {
    // Ignore fullscreen rejections so the game can still start.
  }
}

function isWall(x, y) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const row = MAP[cellY];
  if (!row) {
    return true;
  }
  return row[cellX] !== "0";
}

function canMoveTo(x, y, radius = PLAYER_RADIUS) {
  return (
    !isWall(x - radius, y - radius) &&
    !isWall(x + radius, y - radius) &&
    !isWall(x - radius, y + radius) &&
    !isWall(x + radius, y + radius)
  );
}

function wrapAngle(angle) {
  if (angle < -Math.PI) {
    return angle + TAU;
  }
  if (angle > Math.PI) {
    return angle - TAU;
  }
  return angle;
}

function castRay(originX, originY, angle, limit = MAX_DEPTH) {
  const step = 0.02;
  let depth = 0;

  while (depth < limit) {
    depth += step;
    const x = originX + Math.cos(angle) * depth;
    const y = originY + Math.sin(angle) * depth;

    if (isWall(x, y)) {
      return { distance: depth, hitX: x, hitY: y };
    }
  }

  return { distance: limit, hitX: originX + Math.cos(angle) * limit, hitY: originY + Math.sin(angle) * limit };
}

function hasLineOfSight(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const distance = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const hit = castRay(ax, ay, angle, distance);
  return hit.distance >= distance - 0.05;
}

function damageEnemy(enemy, amount) {
  enemy.health = Math.max(0, enemy.health - amount);

  if (enemy.health <= 0) {
    if (Math.random() < 0.32) {
      const dropTypes = ["rapid", "shield", "surge"];
      const type = dropTypes[Math.floor(Math.random() * dropTypes.length)];
      state.powerUps.push(createPowerUp(type, enemy.x, enemy.y));
    }
    const aliveEnemies = state.enemies.filter((currentEnemy) => currentEnemy.health > 0);
    if (aliveEnemies.length === 0) {
      state.round += 1;
      spawnRound(state.round);
      state.player.health = 100;
      state.player.lastHitTimer = 0;
      state.roundBannerTimer = 2.2;
      state.roundBannerText = `ROUND ${state.round} // HEALTH RESTORED`;
    }
  }
}

function damagePlayer(amount) {
  const adjustedAmount = state.player.shieldTimer > 0 ? amount * 0.45 : amount;
  state.player.health = Math.max(0, state.player.health - adjustedAmount);
  state.player.lastHitTimer = 0;
  if (state.player.health <= 0) {
    if (state.overlayTimeoutId) {
      window.clearTimeout(state.overlayTimeoutId);
      state.overlayTimeoutId = null;
    }
    state.running = false;
    setStartOverlay(false);
    setOverlay(
      `You were eliminated in round ${state.round}.`,
      `The run ended after clearing ${Math.max(0, state.round - 1)} round${state.round - 1 === 1 ? "" : "s"}. Press Start Match to reset.`,
      "Defeat"
    );
  }
}

function addProjectile(owner, angle, maxDistance, originX, originY) {
  state.projectiles.push({
    owner,
    angle,
    distance: 0,
    maxDistance,
    speed: owner === "player" ? 18 : 14,
    originX,
    originY
  });
}

function firePlayerShot() {
  if (!state.running || state.player.shotCooldown > 0) {
    return;
  }

  state.player.shotCooldown = state.player.rapidFireTimer > 0 ? 0.12 : 0.28;
  state.muzzleFlash = 0.08;
  let bestTarget = null;
  let shotDistance = MAX_DEPTH;

  for (const enemy of state.enemies) {
    if (enemy.health <= 0) {
      continue;
    }

    const dx = enemy.x - state.player.x;
    const dy = enemy.y - state.player.y;
    const distance = Math.hypot(dx, dy);
    const enemyAngle = Math.atan2(dy, dx);
    const delta = Math.abs(wrapAngle(enemyAngle - state.player.angle));
    const aimWindow = 0.14 + 0.03 / Math.max(1, distance);

    if (delta < aimWindow && hasLineOfSight(state.player.x, state.player.y, enemy.x, enemy.y)) {
      if (!bestTarget || delta < bestTarget.delta || (delta === bestTarget.delta && distance < bestTarget.distance)) {
        bestTarget = { enemy, delta, distance };
      }
    }
  }

  if (bestTarget) {
    shotDistance = bestTarget.distance;
  } else {
    shotDistance = castRay(state.player.x, state.player.y, state.player.angle).distance;
  }
  addProjectile("player", state.player.angle, shotDistance, state.player.x, state.player.y);

  if (bestTarget) {
    damageEnemy(bestTarget.enemy, 24);
  }
}

async function startMatch() {
  if (state.overlayTimeoutId) {
    window.clearTimeout(state.overlayTimeoutId);
    state.overlayTimeoutId = null;
  }
  state.difficulty = Number(difficultySelect.value);
  state.round = 1;
  resetPlayer();
  spawnRound(state.round);
  setStartOverlay(true);
  await enterFullscreen();
  state.running = true;
  state.lastTime = performance.now();
  state.roundBannerTimer = 2;
  state.roundBannerText = "ROUND 1 // RECOVERY ACTIVE";
  setOverlay("", "", "", true);
}

function updatePlayer(dt) {
  const speedBoost = state.player.speedTimer > 0 ? 1.45 : 1;
  if (keys.ArrowLeft) {
    state.player.angle -= TURN_SPEED * dt;
  }
  if (keys.ArrowRight) {
    state.player.angle += TURN_SPEED * dt;
  }

  let move = 0;
  if (keys.ArrowUp) {
    move += MOVE_SPEED * speedBoost * dt;
  }
  if (keys.ArrowDown) {
    move -= MOVE_SPEED * speedBoost * dt * 0.75;
  }

  if (move !== 0) {
    const nextX = state.player.x + Math.cos(state.player.angle) * move;
    const nextY = state.player.y + Math.sin(state.player.angle) * move;

    if (canMoveTo(nextX, state.player.y)) {
      state.player.x = nextX;
    }
    if (canMoveTo(state.player.x, nextY)) {
      state.player.y = nextY;
    }
  }

  if (state.player.shotCooldown > 0) {
    state.player.shotCooldown -= dt;
  }

  state.player.lastHitTimer += dt;
  if (state.player.lastHitTimer >= 1.8 && state.player.health < 100) {
    state.player.health = 100;
  }

  state.player.rapidFireTimer = Math.max(0, state.player.rapidFireTimer - dt);
  state.player.shieldTimer = Math.max(0, state.player.shieldTimer - dt);
  state.player.speedTimer = Math.max(0, state.player.speedTimer - dt);
  updatePowerUps(dt);
}

function updatePowerUps(dt) {
  for (const powerUp of state.powerUps) {
    powerUp.pulse += dt * 2.4;
  }

  state.powerUps = state.powerUps.filter((powerUp) => {
    const distance = Math.hypot(powerUp.x - state.player.x, powerUp.y - state.player.y);
    if (distance > 0.55) {
      return true;
    }

    applyPowerUp(powerUp.type);
    return false;
  });
}

function applyPowerUp(type) {
  if (type === "rapid") {
    state.player.rapidFireTimer = 8;
    state.roundBannerText = "RAPID FIRE ONLINE";
  } else if (type === "shield") {
    state.player.shieldTimer = 10;
    state.roundBannerText = "PRISM SHIELD ONLINE";
  } else {
    state.player.speedTimer = 8;
    state.roundBannerText = "SURGE DRIVE ONLINE";
  }
  state.roundBannerTimer = 1.8;
}

function updateEnemy(enemy, dt, index) {
  const difficulty = state.difficulty;
  const dx = state.player.x - enemy.x;
  const dy = state.player.y - enemy.y;
  const distance = Math.hypot(dx, dy);
  const targetAngle = Math.atan2(dy, dx);
  const turnRate = 1.1 + difficulty * 0.45 + index * 0.04;
  const moveSpeed = 1.1 + difficulty * 0.28 + Math.min(0.45, index * 0.03);
  const strafeSpeed = 0.5 + difficulty * 0.12 + index * 0.02;
  const shotRate = Math.max(0.3, 1.65 - difficulty * 0.18 - index * 0.02);
  const shotDamage = 9 + difficulty * 3;

  const angleDiff = wrapAngle(targetAngle - enemy.angle);
  enemy.angle += Math.max(-turnRate * dt, Math.min(turnRate * dt, angleDiff));

  enemy.strafeTimer -= dt;
  if (enemy.strafeTimer <= 0) {
    enemy.strafeDir *= -1;
    enemy.strafeTimer = 0.55 + Math.random() * Math.max(0.35, 1.3 - difficulty * 0.12);
  }

  const hasSight = hasLineOfSight(enemy.x, enemy.y, state.player.x, state.player.y);
  const desiredForward = hasSight
    ? (distance > 4.4 ? moveSpeed : distance < 3 ? -moveSpeed * 0.75 : 0)
    : moveSpeed * 0.6;

  const tryMove = (amount, angle) => {
    const nextX = enemy.x + Math.cos(angle) * amount * dt;
    const nextY = enemy.y + Math.sin(angle) * amount * dt;
    if (canMoveTo(nextX, enemy.y)) {
      enemy.x = nextX;
    }
    if (canMoveTo(enemy.x, nextY)) {
      enemy.y = nextY;
    }
  };

  tryMove(desiredForward, enemy.angle);
  tryMove(strafeSpeed * enemy.strafeDir, enemy.angle + Math.PI / 2);

  if (enemy.fireLockTimer > 0) {
    enemy.fireLockTimer -= dt;
  }

  if (enemy.shotCooldown > 0) {
    enemy.shotCooldown -= dt;
  }

  const aimTolerance = Math.max(0.08, 0.2 - difficulty * 0.02);
  if (
    hasSight &&
    distance < 8 &&
    Math.abs(angleDiff) < aimTolerance &&
    enemy.shotCooldown <= 0 &&
    enemy.fireLockTimer <= 0
  ) {
    addProjectile("enemy", enemy.angle, distance, enemy.x, enemy.y);
    damagePlayer(shotDamage);
    enemy.shotCooldown = shotRate;
  }
}

function updateProjectiles(dt) {
  state.projectiles = state.projectiles.filter((projectile) => {
    projectile.distance += projectile.speed * dt;
    return projectile.distance < projectile.maxDistance;
  });
}

function renderScene() {
  const width = canvas.width;
  const height = canvas.height;
  const horizon = height * 0.5;
  state.wallDistances = new Array(width);

  const ceiling = ctx.createLinearGradient(0, 0, 0, horizon);
  ceiling.addColorStop(0, "#103c8c");
  ceiling.addColorStop(0.55, "#0a234f");
  ceiling.addColorStop(1, "#08142f");
  ctx.fillStyle = ceiling;
  ctx.fillRect(0, 0, width, horizon);

  const floor = ctx.createLinearGradient(0, horizon, 0, height);
  floor.addColorStop(0, "#081632");
  floor.addColorStop(1, "#020814");
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, width, height - horizon);

  for (let i = 0; i < width; i += 2) {
    const rayAngle = state.player.angle - HALF_FOV + (i / width) * FOV;
    const hit = castRay(state.player.x, state.player.y, rayAngle);
    const correctedDistance = hit.distance * Math.cos(rayAngle - state.player.angle);
    state.wallDistances[i] = correctedDistance;
    state.wallDistances[i + 1] = correctedDistance;
    const wallHeight = Math.min(height, (height * 0.9) / Math.max(correctedDistance, 0.0001));
    const top = (height - wallHeight) / 2;
    const shade = Math.max(0.15, 1 - correctedDistance / MAX_DEPTH);
    const glow = Math.floor(255 * shade);

    ctx.fillStyle = `rgb(${18 + Math.floor(glow * 0.24)}, ${84 + Math.floor(glow * 0.25)}, ${155 + glow})`;
    ctx.fillRect(i, top, 2, wallHeight);

    ctx.fillStyle = `rgba(110, 242, 255, ${0.04 + shade * 0.08})`;
    ctx.fillRect(i, top, 2, 4);

    const floorDepth = Math.max(0, correctedDistance);
    const beamAlpha = Math.max(0, 0.2 - floorDepth * 0.018);
    ctx.fillStyle = `rgba(77, 141, 255, ${beamAlpha})`;
    ctx.fillRect(i, horizon + wallHeight / 2, 2, height - (horizon + wallHeight / 2));
  }

  renderProjectiles();
  renderPowerUps();
  renderEnemySprites();
  renderArenaGlow();
  renderCrosshair();
  renderCanvasHud();
  renderDamageVignette();
}

function projectWorldToScreen(worldX, worldY, heightOffset = 0.5) {
  const dx = worldX - state.player.x;
  const dy = worldY - state.player.y;
  const distance = Math.hypot(dx, dy);
  const relativeAngle = wrapAngle(Math.atan2(dy, dx) - state.player.angle);

  if (Math.abs(relativeAngle) > HALF_FOV + 0.35) {
    return null;
  }

  const screenX = (relativeAngle / FOV + 0.5) * canvas.width;
  if (distance > (state.wallDistances[Math.round(screenX)] ?? MAX_DEPTH) + 0.08) {
    return null;
  }

  const projectedHeight = canvas.height * 0.9 / Math.max(distance, 0.0001);
  const baseY = canvas.height * 0.5 + projectedHeight * 0.35;
  return {
    x: screenX,
    y: baseY - projectedHeight * heightOffset,
    distance
  };
}

function renderProjectiles() {
  for (const projectile of state.projectiles) {
    const startX = projectile.owner === "player"
      ? projectile.originX + Math.cos(projectile.angle) * 0.35
      : projectile.originX;
    const startY = projectile.owner === "player"
      ? projectile.originY + Math.sin(projectile.angle) * 0.35
      : projectile.originY;

    const worldX = startX + Math.cos(projectile.angle) * projectile.distance;
    const worldY = startY + Math.sin(projectile.angle) * projectile.distance;
    const projected = projectWorldToScreen(worldX, worldY, 0.42);

    if (!projected) {
      continue;
    }

    const radius = Math.max(2.5, 10 / Math.max(projected.distance, 1));
    const glow = ctx.createRadialGradient(projected.x, projected.y, 0, projected.x, projected.y, radius * 3.2);
    const coreColor = projectile.owner === "player" ? "255, 245, 170" : "255, 110, 180";
    const auraColor = projectile.owner === "player" ? "110, 242, 255" : "77, 141, 255";
    glow.addColorStop(0, `rgba(${coreColor}, 0.95)`);
    glow.addColorStop(0.45, `rgba(${auraColor}, 0.48)`);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(projected.x, projected.y, radius * 3.2, 0, TAU);
    ctx.fill();

    ctx.fillStyle = `rgba(${coreColor}, 0.98)`;
    ctx.beginPath();
    ctx.arc(projected.x, projected.y, radius, 0, TAU);
    ctx.fill();
  }
}

function renderPowerUps() {
  const sprites = state.powerUps
    .map((powerUp) => {
      const projected = projectWorldToScreen(powerUp.x, powerUp.y, 0.48 + Math.sin(powerUp.pulse) * 0.05);
      return projected ? { powerUp, projected } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.projected.distance - a.projected.distance);

  for (const sprite of sprites) {
    const { powerUp, projected } = sprite;
    const radius = Math.max(10, 28 / Math.max(projected.distance, 1));
    const palette = getPowerUpPalette(powerUp.type);
    const glow = ctx.createRadialGradient(projected.x, projected.y, 0, projected.x, projected.y, radius * 2.8);
    glow.addColorStop(0, palette.core);
    glow.addColorStop(0.5, palette.glow);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(projected.x, projected.y, radius * 2.8, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (powerUp.type === "rapid") {
      ctx.moveTo(projected.x - radius * 0.55, projected.y);
      ctx.lineTo(projected.x + radius * 0.55, projected.y);
      ctx.moveTo(projected.x, projected.y - radius * 0.65);
      ctx.lineTo(projected.x, projected.y + radius * 0.65);
    } else if (powerUp.type === "shield") {
      ctx.arc(projected.x, projected.y, radius * 0.7, 0, TAU);
    } else {
      ctx.moveTo(projected.x - radius * 0.55, projected.y + radius * 0.45);
      ctx.lineTo(projected.x, projected.y - radius * 0.7);
      ctx.lineTo(projected.x + radius * 0.55, projected.y + radius * 0.45);
    }
    ctx.stroke();
  }
}

function getPowerUpPalette(type) {
  if (type === "rapid") {
    return {
      core: "rgba(255, 245, 170, 0.96)",
      glow: "rgba(255, 171, 78, 0.5)",
      stroke: "#fff3a2"
    };
  }
  if (type === "shield") {
    return {
      core: "rgba(110, 242, 255, 0.96)",
      glow: "rgba(77, 141, 255, 0.48)",
      stroke: "#9af7ff"
    };
  }
  return {
    core: "rgba(206, 255, 88, 0.96)",
    glow: "rgba(110, 242, 255, 0.42)",
    stroke: "#ddff8d"
  };
}

function renderEnemySprites() {
  const sprites = state.enemies
    .filter((enemy) => enemy.health > 0)
    .map((enemy) => {
      const dx = enemy.x - state.player.x;
      const dy = enemy.y - state.player.y;
      const distance = Math.hypot(dx, dy);
      const angleToEnemy = Math.atan2(dy, dx);
      const relativeAngle = wrapAngle(angleToEnemy - state.player.angle);
      return { enemy, distance, relativeAngle };
    })
    .filter((sprite) => Math.abs(sprite.relativeAngle) < HALF_FOV + 0.35)
    .sort((a, b) => b.distance - a.distance);

  for (const sprite of sprites) {
    renderEnemySprite(sprite.enemy, sprite.distance, sprite.relativeAngle);
  }
}

function renderEnemySprite(enemy, distance, relativeAngle) {
  const centerX = (relativeAngle / FOV + 0.5) * canvas.width;
  const size = Math.min(canvas.height * 0.78, 420 / Math.max(distance, 0.55));
  const centerY = canvas.height * 0.54;
  const x = centerX - size / 2;
  const y = centerY - size / 2;
  const left = Math.max(0, Math.floor(x));
  const right = Math.min(canvas.width - 1, Math.ceil(x + size));

  let visible = false;
  for (let column = left; column <= right; column += 1) {
    if (distance < (state.wallDistances[column] ?? MAX_DEPTH) + 0.12) {
      visible = true;
      break;
    }
  }

  if (!visible) {
    return;
  }

  const hueShift = enemy.id.length % 2 === 0;
  const body = ctx.createLinearGradient(x, y, x + size, y + size);
  body.addColorStop(0, hueShift ? "rgba(77, 141, 255, 0.98)" : "rgba(110, 242, 255, 0.98)");
  body.addColorStop(1, hueShift ? "rgba(255, 79, 216, 0.92)" : "rgba(167, 114, 255, 0.92)");

  ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
  ctx.beginPath();
  ctx.ellipse(centerX, y + size * 0.97, size * 0.24, size * 0.1, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(centerX, y + size * 0.22, size * 0.14, 0, TAU);
  ctx.fill();

  ctx.fillRect(centerX - size * 0.12, y + size * 0.34, size * 0.24, size * 0.34);
  ctx.fillRect(centerX - size * 0.33, y + size * 0.39, size * 0.17, size * 0.11);
  ctx.fillRect(centerX + size * 0.16, y + size * 0.39, size * 0.17, size * 0.11);
  ctx.fillRect(centerX - size * 0.19, y + size * 0.68, size * 0.12, size * 0.26);
  ctx.fillRect(centerX + size * 0.07, y + size * 0.68, size * 0.12, size * 0.26);

  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(centerX - size * 0.1, y + size * 0.38, size * 0.2, size * 0.08);

  ctx.fillStyle = "#d9fbff";
  ctx.fillRect(centerX - size * 0.08, y + size * 0.19, size * 0.16, size * 0.05);
  ctx.fillStyle = "#73f2ff";
  ctx.fillRect(centerX - size * 0.05, y + size * 0.48, size * 0.1, size * 0.14);
  ctx.fillStyle = "#f8ff9a";
  ctx.beginPath();
  ctx.arc(centerX - size * 0.04, y + size * 0.22, size * 0.022, 0, TAU);
  ctx.arc(centerX + size * 0.04, y + size * 0.22, size * 0.022, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.lineWidth = Math.max(1, size * 0.012);
  ctx.beginPath();
  ctx.moveTo(centerX - size * 0.16, y + size * 0.5);
  ctx.lineTo(centerX + size * 0.16, y + size * 0.5);
  ctx.moveTo(centerX, y + size * 0.34);
  ctx.lineTo(centerX, y + size * 0.68);
  ctx.stroke();
}

function renderArenaGlow() {
  const pulse = 0.5 + Math.sin(performance.now() * 0.003) * 0.14;

  for (let i = 0; i < 9; i += 1) {
    const bandY = canvas.height * 0.55 + i * 18;
    ctx.strokeStyle = `rgba(${55 + i * 7}, ${165 + i * 5}, 255, ${0.03 + pulse * 0.025})`;
    ctx.beginPath();
    ctx.moveTo(0, bandY);
    ctx.lineTo(canvas.width, bandY - 14);
    ctx.stroke();
  }

  if (state.muzzleFlash > 0) {
    const alpha = state.muzzleFlash / 0.08;
    const gradient = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height * 0.72,
      0,
      canvas.width / 2,
      canvas.height * 0.72,
      canvas.width * 0.24
    );
    gradient.addColorStop(0, `rgba(110, 242, 255, ${0.34 * alpha})`);
    gradient.addColorStop(1, "rgba(255, 245, 180, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

function renderCanvasHud() {
  const panelWidth = canvas.width - 48;
  const panelHeight = 112;
  const x = 24;
  const y = 18;

  ctx.fillStyle = "rgba(4, 14, 34, 0.66)";
  ctx.fillRect(x, y, panelWidth, panelHeight);
  ctx.strokeStyle = "rgba(110, 242, 255, 0.26)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, panelWidth, panelHeight);

  const aliveEnemies = state.enemies.filter((enemy) => enemy.health > 0).length;
  const primaryEnemy = state.enemies.find((enemy) => enemy.health > 0);
  const enemyHealth = primaryEnemy ? primaryEnemy.health / 100 : 0;
  const playerHealth = state.player.health / 100;
  const safeHeal = Math.max(0, Math.min(1, state.player.lastHitTimer / 1.8));

  ctx.font = '700 15px "Orbitron", sans-serif';
  ctx.fillStyle = "#d9fbff";
  ctx.fillText(`HP ${Math.ceil(state.player.health)}`, x + 18, y + 24);
  ctx.fillText(`ROUND ${state.round}`, x + 200, y + 24);
  ctx.fillText(`BOTS ${aliveEnemies}`, x + 380, y + 24);
  ctx.fillText(`DIFF ${state.difficulty}`, x + 530, y + 24);

  drawHudBar(x + 18, y + 38, 250, 16, playerHealth, "#6ef2ff", "#2f6fff");
  drawHudBar(x + 18, y + 62, 250, 10, Math.max(0, 1 - state.player.shotCooldown / 0.28), "#fff6a8", "#ffb55a");
  drawHudBar(x + 310, y + 38, 250, 16, enemyHealth, "#ff68c9", "#8b7dff");
  drawHudBar(x + 310, y + 62, 250, 10, safeHeal, "#85ffb6", "#49d79b");

  ctx.font = '600 11px "Orbitron", sans-serif';
  ctx.fillStyle = "#9fbee0";
  ctx.fillText("PLAYER", x + 18, y + 76);
  ctx.fillText("WEAPON", x + 198, y + 76);
  ctx.fillText("TARGET", x + 310, y + 76);
  ctx.fillText("AUTO HEAL", x + 438, y + 76);

  const effects = getActiveEffects();
  ctx.fillStyle = effects.length > 0 ? "#dfffe9" : "#8fa8c7";
  ctx.fillText(effects.length > 0 ? effects.join("  //  ") : "NO POWER-UP ACTIVE", x + 18, y + 98);

  if (state.roundBannerTimer > 0) {
    renderRoundBanner();
  }
}

function getActiveEffects() {
  const effects = [];
  if (state.player.rapidFireTimer > 0) {
    effects.push(`RAPID ${state.player.rapidFireTimer.toFixed(1)}S`);
  }
  if (state.player.shieldTimer > 0) {
    effects.push(`SHIELD ${state.player.shieldTimer.toFixed(1)}S`);
  }
  if (state.player.speedTimer > 0) {
    effects.push(`SURGE ${state.player.speedTimer.toFixed(1)}S`);
  }
  return effects;
}

function drawHudBar(x, y, width, height, fillRatio, colorA, colorB) {
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(x, y, width, height);
  const clamped = Math.max(0, Math.min(1, fillRatio));
  const gradient = ctx.createLinearGradient(x, y, x + width, y);
  gradient.addColorStop(0, colorA);
  gradient.addColorStop(1, colorB);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width * clamped, height);
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.strokeRect(x, y, width, height);
}

function renderRoundBanner() {
  const alpha = Math.min(1, state.roundBannerTimer / 0.4, (2.2 - state.roundBannerTimer) / 0.4);
  const bannerWidth = 380;
  const bannerHeight = 38;
  const x = (canvas.width - bannerWidth) / 2;
  const y = 136;

  ctx.fillStyle = `rgba(4, 18, 40, ${0.58 * alpha})`;
  ctx.fillRect(x, y, bannerWidth, bannerHeight);
  ctx.strokeStyle = `rgba(110, 242, 255, ${0.42 * alpha})`;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, bannerWidth, bannerHeight);

  ctx.font = '700 18px "Orbitron", sans-serif';
  ctx.fillStyle = `rgba(217, 251, 255, ${alpha})`;
  ctx.textAlign = "center";
  ctx.fillText(state.roundBannerText, canvas.width / 2, y + 25);
  ctx.textAlign = "start";
}

function renderCrosshair() {
  const x = canvas.width / 2;
  const y = canvas.height / 2;
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 2;

  ctx.beginPath();
  ctx.moveTo(x - 14, y);
  ctx.lineTo(x - 4, y);
  ctx.moveTo(x + 4, y);
  ctx.lineTo(x + 14, y);
  ctx.moveTo(x, y - 14);
  ctx.lineTo(x, y - 4);
  ctx.moveTo(x, y + 4);
  ctx.lineTo(x, y + 14);
  ctx.stroke();
}

function renderDamageVignette() {
  const damage = 1 - state.player.health / 100;
  if (damage <= 0) {
    return;
  }

  const vignette = ctx.createRadialGradient(
    canvas.width / 2,
    canvas.height / 2,
    canvas.width * 0.2,
    canvas.width / 2,
    canvas.height / 2,
    canvas.width * 0.7
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, `rgba(255, 45, 98, ${0.34 * damage})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function tick(timestamp) {
  const dt = Math.min(0.033, (timestamp - state.lastTime) / 1000 || 0);
  state.lastTime = timestamp;

  if (state.running) {
    updatePlayer(dt);
    for (const [index, enemy] of state.enemies.entries()) {
      if (enemy.health > 0) {
        updateEnemy(enemy, dt, index);
      }
    }
    updateProjectiles(dt);
    state.roundBannerTimer = Math.max(0, state.roundBannerTimer - dt);
    state.muzzleFlash = Math.max(0, state.muzzleFlash - dt);
  }

  renderScene();
  requestAnimationFrame(tick);
}

document.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    event.preventDefault();
    firePlayerShot();
    return;
  }

  if (event.key in keys) {
    event.preventDefault();
    keys[event.key] = true;
  }
});

document.addEventListener("keyup", (event) => {
  if (event.key in keys) {
    keys[event.key] = false;
  }
});

startButton.addEventListener("click", startMatch);
difficultySelect.addEventListener("change", () => {
  state.difficulty = Number(difficultySelect.value);
});

setStartOverlay(false);
renderScene();
requestAnimationFrame((timestamp) => {
  state.lastTime = timestamp;
  requestAnimationFrame(tick);
});
