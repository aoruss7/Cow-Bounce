(() => {
  /** CONFIG */
  const CANVAS_WIDTH = 420;
  const CANVAS_HEIGHT = 720;
  const GRAVITY = 0.18; // daha yavaş düşüş
  const JUMP_VELOCITY = -10; // daha yüksek zıplama
  const HORIZONTAL_SPEED = 3.2;
  const PLATFORM_GAP_MIN = 70; // biraz aç
  const PLATFORM_GAP_MAX = 105; // biraz aç
  const PLATFORM_WIDTH_MIN = 70;
  const PLATFORM_WIDTH_MAX = 130;
  const COLLECTIBLE_CHANCE = 0.2;
  const OBSTACLE_CHANCE = 0.2;

  /** SETUP */
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  // SPRITE: Cow image (place file at `cow_Oyunu/assets/cow.png`)
  const cowImg = new Image();
  cowImg.src = 'assets/cow.png';
  let cowReady = false;
  let cowWarned = false;
  cowImg.onload = () => { cowReady = true; };
  // 5 sn içinde gelmezse konsola uyarı
  setTimeout(() => {
    if (!cowReady && !cowWarned) {
      cowWarned = true;
      console.warn('Cow sprite failed to load. Please place the image at `cow_Oyunu/assets/cow.png`.');
    }
  }, 5000);

  // SPRITE: Milk collectible
  const milkImg = new Image();
  milkImg.src = 'assets/milk.png';
  let milkReady = false;
  milkImg.onload = () => { milkReady = true; };

  // SOUND: play on collect
  const cowSound = new Audio('assets/cow_sound.wav');
  let audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    try {
      const a = cowSound.cloneNode();
      a.volume = 0; // sessiz deneme -> izin almak için
      a.play().then(() => { audioUnlocked = true; }).catch(() => {});
    } catch (_) {}
  }
  function playCollectSound() {
    try {
      const a = cowSound.cloneNode();
      a.volume = 0.7;
      a.currentTime = 0;
      a.play();
    } catch (_) {}
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rand = (a, b) => a + Math.random() * (b - a);

  const state = {
    running: true,
    score: 0,
    best: Number(localStorage.getItem('cow_jump_best') || 0),
    cameraY: 0,
  };

  const player = {
    x: CANVAS_WIDTH * 0.5,
    y: CANVAS_HEIGHT - 60,
    vx: 0,
    vy: 0,
    r: 18,
    onGround: false,
    color: '#2b2d42',
  };

  /** INPUT */
  const keys = new Set();
  addEventListener('keydown', (e) => {
    const isSpace = e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar' || e.key === 'Space';
    const isControl = ['ArrowLeft', 'ArrowRight', 'a', 'd', 'A', 'D'].includes(e.key) || isSpace;
    if (isControl) e.preventDefault();

    unlockAudio();

    if (isSpace) {
      if (!state.running) restart();
      return; // space tuşunu hareket setine ekleme
    }
    keys.add(e.key.toLowerCase());
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  // Tıklama ile yeniden başlat + audio unlock
  canvas.addEventListener('pointerdown', () => { unlockAudio(); if (!state.running) restart(); });

  /** WORLD */
  /** Platforms, coins, spikes */
  const platforms = [];
  const collectibles = [];
  const obstacles = [];
  const hudPopups = []; // HUD +10 animasyonu için

  function createPlatform(y) {
    const width = rand(PLATFORM_WIDTH_MIN, PLATFORM_WIDTH_MAX);
    const x = rand(10, CANVAS_WIDTH - width - 10);
    const typeRoll = Math.random();
    let type = 'normal';
    if (typeRoll < 0.1) type = 'break';
    if (typeRoll >= 0.1 && typeRoll < 0.18) type = 'bounce';
    const platform = { x, y, width, height: 12, type, broken: false, alpha: 1 };
    platforms.push(platform);

    // maybe collectible
    if (Math.random() < COLLECTIBLE_CHANCE) {
      collectibles.push({ x: x + width * 0.5, y: y - 18, r: 12, taken: false });
    }
    // maybe obstacle (group of 2 or 3 spikes)
    if (Math.random() < OBSTACLE_CHANCE) {
      const ow = 16;
      const gap = 4;
      const count = Math.random() < 0.5 ? 2 : 3;
      const totalW = count * ow + (count - 1) * gap;
      const ox = x + rand(0, Math.max(2, width - totalW));
      obstacles.push({ x: ox, y: y - 10, w: ow, h: 10, n: count, gap });
    }
  }

  function bootstrapWorld() {
    platforms.length = 0;
    collectibles.length = 0;
    obstacles.length = 0;

    // base floor
    platforms.push({ x: 0, y: CANVAS_HEIGHT - 20, width: CANVAS_WIDTH, height: 20, type: 'solid' });

    let y = CANVAS_HEIGHT - 80;
    while (y > -4000) {
      createPlatform(y);
      y -= rand(PLATFORM_GAP_MIN, PLATFORM_GAP_MAX);
    }
  }

  function restart() {
    state.running = true;
    state.score = 0;
    state.cameraY = 0;
    player.x = CANVAS_WIDTH * 0.5;
    player.y = CANVAS_HEIGHT - 60;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    hudPopups.length = 0;
    bootstrapWorld();
  }

  bootstrapWorld();

  /** PHYSICS */
  function update(dt) {
    if (!state.running) return;

    // horizontal input
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    player.vx = 0;
    if (left) player.vx -= HORIZONTAL_SPEED;
    if (right) player.vx += HORIZONTAL_SPEED;

    // wrap horizontally
    player.x += player.vx;
    if (player.x < -player.r) player.x = CANVAS_WIDTH + player.r;
    if (player.x > CANVAS_WIDTH + player.r) player.x = -player.r;

    // gravity
    player.vy += GRAVITY;
    player.y += player.vy;

    // camera follows upward only
    const targetCamY = Math.min(state.cameraY, player.y - CANVAS_HEIGHT * 0.4);
    state.cameraY = Math.min(state.cameraY, targetCamY);

    // Collision with platforms (only when falling)
    if (player.vy > 0) {
      for (let p of platforms) {
        // kırılmış sarı platformlar artık çarpışmasın
        if (p.type === 'break' && p.broken) continue;
        const py = p.y;
        if (
          player.y + player.r > py &&
          player.y + player.r < py + p.height + 10 &&
          player.x > p.x - player.r &&
          player.x < p.x + p.width + player.r
        ) {
          if (p.type === 'break') {
            if (!p.broken) {
              // sarı bir kez kullan ve fade animasyonu başlat
              p.broken = true;
              p.alpha = 1;
              player.vy = JUMP_VELOCITY; // normal zıplama gücü
            }
          } else if (p.type === 'bounce') {
            player.vy = JUMP_VELOCITY * 1.2; // biraz daha kuvvetli sekme
          } else {
            player.vy = JUMP_VELOCITY;
          }
          player.y = py - player.r;
          state.score = Math.max(state.score, Math.round((-player.y + CANVAS_HEIGHT) * 0.1));
        }
      }
    }

    // Fade-out animasyonu ve temizleme
    for (let p of platforms) {
      if (p.type === 'break' && p.broken) {
        p.alpha = Math.max(0, p.alpha - 0.08 * dt);
        p.y += 0.6 * dt; // hafif aşağı sarkma efekti
      }
    }
    for (let i = platforms.length - 1; i >= 0; i--) {
      const p = platforms[i];
      if (p.type === 'break' && p.broken && p.alpha <= 0.02) {
        platforms.splice(i, 1);
      }
    }

    // Obstacles (spikes)
    for (let s of obstacles) {
      const count = s.n || 1;
      const gap = s.gap || 0;
      for (let i = 0; i < count; i++) {
        const sx = s.x + i * (s.w + gap);
        if (
          player.x > sx - player.r &&
          player.x < sx + s.w + player.r &&
          player.y > s.y - player.r &&
          player.y < s.y + s.h + player.r
        ) {
          gameOver();
        }
      }
    }

    // Collectibles
    for (let c of collectibles) {
      if (!c.taken) {
        const dx = player.x - c.x;
        const dy = player.y - c.y;
        if (dx * dx + dy * dy < (player.r + c.r) * (player.r + c.r)) {
          c.taken = true;
          state.score += 10; // süt başına +10
          hudPopups.push({ ttl: 40, value: 10 });
          playCollectSound();
        }
      }
    }

    // Recycle platforms below camera
    const minY = state.cameraY + CANVAS_HEIGHT + 80;
    for (let i = platforms.length - 1; i >= 0; i--) {
      if (platforms[i].y > minY) {
        platforms.splice(i, 1);
      }
    }
    for (let i = collectibles.length - 1; i >= 0; i--) {
      if (collectibles[i].y > minY) collectibles.splice(i, 1);
    }
    for (let i = obstacles.length - 1; i >= 0; i--) {
      if (obstacles[i].y > minY) obstacles.splice(i, 1);
    }

    // Ensure enough platforms above
    let highestY = Infinity;
    for (let p of platforms) highestY = Math.min(highestY, p.y);
    while (highestY > state.cameraY - 800) {
      const newY = highestY - rand(PLATFORM_GAP_MIN, PLATFORM_GAP_MAX);
      createPlatform(newY);
      highestY = newY;
    }

    // Death when falling below camera
    if (player.y - state.cameraY > CANVAS_HEIGHT + 60) {
      gameOver();
    }
  }

  function gameOver() {
    state.running = false;
    state.best = Math.max(state.best, state.score);
    localStorage.setItem('cow_jump_best', String(state.best));
  }

  /** RENDER */
  function draw() {
    // sky gradient background
    const skyTop = '#b6f0ff';
    const skyBottom = '#e7fbff';
    const g = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    g.addColorStop(0, skyTop);
    g.addColorStop(1, skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.save();
    ctx.translate(0, -state.cameraY);

    // Platforms
    for (let p of platforms) {
      const isBreak = p.type === 'break';
      const isBounce = p.type === 'bounce';
      ctx.fillStyle = isBounce ? '#8ef58c' : isBreak ? '#f59e0b' : '#7dd3fc';
      if (p.type === 'solid') ctx.fillStyle = '#60a5fa';
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = isBreak ? (p.broken ? Math.max(0, p.alpha) : 1) : 1;
      ctx.fillRect(Math.floor(p.x), Math.floor(p.y), Math.floor(p.width), p.height);
      ctx.globalAlpha = prevAlpha;
    }

    // Obstacles (spike groups)
    ctx.fillStyle = '#ef4444';
    for (let s of obstacles) {
      const count = s.n || 1;
      const gap = s.gap || 0;
      for (let i = 0; i < count; i++) {
        const sx = s.x + i * (s.w + gap);
        ctx.beginPath();
        ctx.moveTo(sx, s.y + s.h);
        ctx.lineTo(sx + s.w * 0.5, s.y);
        ctx.lineTo(sx + s.w, s.y + s.h);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Collectibles (milk)
    for (let c of collectibles) {
      if (c.taken) continue;
      if (milkReady) {
        // Use natural aspect ratio and integer positioning for sharper result
        const nw = milkImg.naturalWidth || 64;
        const nh = milkImg.naturalHeight || 64;
        const base = Math.max(28, Math.min(52, c.r * 3.6));
        const shortSide = Math.min(nw, nh);
        const scale = base / shortSide;
        const w = Math.round(nw * scale);
        const h = Math.round(nh * scale);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(milkImg, Math.round(c.x - w / 2), Math.round(c.y - h / 2), w, h);
      } else {
        // fallback çizim
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r * 0.6, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Player (cow sprite or fallback)
    drawCow(player.x, player.y, player.r);

    ctx.restore();

    // HUD
    ctx.fillStyle = '#0f172a';
    ctx.font = '16px system-ui, -apple-system, Segoe UI, Roboto';
    ctx.fillText(`Score: ${state.score}`, 14, 24);
    ctx.fillText(`Best: ${state.best}`, 14, 44);

    // HUD +10 popups
    for (let i = 0; i < hudPopups.length; i++) {
      const p = hudPopups[i];
      const t = p.ttl / 40; // 0..1
      ctx.globalAlpha = t;
      ctx.fillStyle = '#16a34a';
      ctx.font = 'bold 16px system-ui, -apple-system, Segoe UI, Roboto';
      const y = 24 - (1 - t) * 18 - i * 2;
      ctx.fillText(`+${p.value}`, 120, y);
      ctx.globalAlpha = 1;
      p.ttl -= 1;
      if (p.ttl <= 0) { hudPopups.splice(i, 1); i--; }
    }

    if (!state.running) {
      drawGameOver();
    }
  }

  function drawCow(x, y, r) {
    if (cowReady) {
      const nw = cowImg.naturalWidth || 128;
      const nh = cowImg.naturalHeight || 128;
      const shortSide = Math.min(nw, nh);
      const base = Math.max(54, Math.min(96, r * 3.2));
      const scale = base / shortSide;
      const w = Math.round(nw * scale);
      const h = Math.round(nh * scale);
      // feet alignment: bottom of sprite ~= y + 1.2*r
      const dx = Math.round(x - w / 2);
      const dy = Math.round(y + 1.2 * r - h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cowImg, dx, dy, w, h);
      return;
    }
    // Fallback vector cow drawing if image not loaded
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, y, r + 6, r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.arc(x - r * 0.4, y - r * 0.2, r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + r * 0.5, y + r * 0.1, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.9, r * 0.7, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fecdd3';
    ctx.beginPath();
    ctx.ellipse(x, y - r * 0.7, r * 0.6, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 1.0, r * 0.08, 0, Math.PI * 2);
    ctx.arc(x + r * 0.25, y - r * 1.0, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.5, y + r * 0.8);
    ctx.lineTo(x - r * 0.5, y + r * 1.2);
    ctx.moveTo(x + r * 0.5, y + r * 0.8);
    ctx.lineTo(x + r * 0.5, y + r * 1.2);
    ctx.stroke();
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px system-ui, -apple-system, Segoe UI, Roboto';
    ctx.textAlign = 'center';
    ctx.fillText('Game Over', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 40);

    ctx.font = '18px system-ui, -apple-system, Segoe UI, Roboto';
    ctx.fillText(`Score: ${state.score}  |  Best: ${state.best}`, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 8);
    ctx.font = '16px system-ui, -apple-system, Segoe UI, Roboto';
    ctx.fillText('Press Space or click to restart', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 26);
    ctx.textAlign = 'left';
  }

  /** MAIN LOOP */
  let last = 0;
  function loop(ts) {
    const dt = clamp((ts - last) / 16.666, 0, 2);
    last = ts;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})(); 