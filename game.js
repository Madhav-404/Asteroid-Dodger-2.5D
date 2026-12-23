const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// UI Elements
const screens = {
    start: document.getElementById('startScreen'),
    pause: document.getElementById('pauseScreen'),
    over: document.getElementById('gameOverScreen'),
    board: document.getElementById('leaderboardScreen')
};

const hud = {
    score: document.getElementById('scoreVal'),
    wave: document.getElementById('waveVal'),
    lives: document.getElementById('livesVal'),
    shield: document.getElementById('shieldVal'),
    gun: document.getElementById('gunVal'),
    record: document.getElementById('recordVal')
};

// 2.5D Perspective Constants (dynamically scaled to full screen)
let W = window.innerWidth;
let H = window.innerHeight;
let VP_X = W / 2;
let VP_Y = H * 0.38; // Vanishing point height
const BASE_FOV = 225; // Wider angle FOV for stronger speed sensation
let currentFov = BASE_FOV;
let FLOOR_Y = 260;
const MAX_Z = 1600;
const GRID_HALF_W = 1400;

function resizeCanvas() {
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W;
    canvas.height = H;
    VP_X = W / 2;
    VP_Y = H * 0.38;
    FLOOR_Y = 260;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Difficulty presets
const DIFFICULTIES = {
    cadet: { baseSpeed: 420, spawnRate: 0.72, maxLives: 4, label: 'Cadet' },
    pilot: { baseSpeed: 540, spawnRate: 0.54, maxLives: 3, label: 'Pilot' },
    ace:   { baseSpeed: 680, spawnRate: 0.40, maxLives: 2, label: 'Ace' }
};

let selectedDifficulty = 'pilot';
let previousScreen = 'start';

// Player Character Sprite
const characterImg = new Image();
characterImg.src = 'character.png';

// YouTube Background Music (Crazy Frog - Axel F: k85mRPqvMbE)
const YT_VIDEO_ID = 'k85mRPqvMbE';
let ytPlayer = null;
let ytReady = false;
let musicEnabled = true;
const musicToggleBtn = document.getElementById('musicToggleBtn');

window.onYouTubeIframeAPIReady = function () {
    ytPlayer = new YT.Player('ytPlayer', {
        height: '1',
        width: '1',
        videoId: YT_VIDEO_ID,
        playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            loop: 1,
            playlist: YT_VIDEO_ID,
            modestbranding: 1,
            playsinline: 1,
            rel: 0
        },
        events: {
            onReady: () => {
                ytReady = true;
                ytPlayer.setVolume(60);
                if (state === 'playing' && musicEnabled) {
                    ytPlayer.playVideo();
                }
            },
            onStateChange: (e) => {
                if (e.data === YT.PlayerState.ENDED && musicEnabled && state === 'playing') {
                    ytPlayer.seekTo(0);
                    ytPlayer.playVideo();
                }
            }
        }
    });
};

function syncMusic() {
    if (!ytReady || !ytPlayer) return;
    try {
        if (musicEnabled && state === 'playing') {
            ytPlayer.unMute();
            ytPlayer.playVideo();
        } else {
            ytPlayer.pauseVideo();
        }
    } catch {
        // Ignore player state errors before user interaction
    }
}

function toggleMusic() {
    musicEnabled = !musicEnabled;
    if (musicToggleBtn) {
        musicToggleBtn.textContent = musicEnabled ? '♪ Music: ON' : '♪ Music: OFF';
        musicToggleBtn.classList.toggle('muted', !musicEnabled);
    }
    syncMusic();
}

// Game State
let state = 'menu'; // menu | playing | paused | gameover
let keys = {};
let lastTime = 0;
let score = 0;
let dodged = 0;
let wave = 1;
let lives = 3;
let speed = 540;
let gridOffset = 0;
let spawnTimer = 0;
let powerupTimer = 6;
let shakeTime = 0;

// Player Ship (in 3D world space)
const player = {
    x: 0,
    y: 120,
    z: 85,
    vx: 0,
    vy: 0,
    tilt: 0,
    radius: 34,
    shield: false,
    invuln: 0,
    gunTime: 0,
    fireCooldown: 0
};

// Entities
let stars = [];
let obstacles = [];
let powerups = [];
let lasers = [];
let particles = [];

// Project 3D world coordinates (x, y, z) to 2D canvas coordinates
function project(x, y, z) {
    const safeZ = Math.max(z, -currentFov + 10);
    const scale = (currentFov / (currentFov + safeZ)) * (Math.min(W, H * 1.6) / 860);
    return {
        x: VP_X + x * scale,
        y: VP_Y + y * scale,
        scale
    };
}

// Initialize Starfield
function initStars() {
    stars = [];
    for (let i = 0; i < 120; i++) {
        stars.push({
            x: (Math.random() - 0.5) * 2400,
            y: (Math.random() - 0.5) * 1400 - 150,
            z: Math.random() * MAX_Z
        });
    }
}

// Create a jagged 2.5D asteroid
function spawnAsteroid() {
    const sides = 8 + Math.floor(Math.random() * 5);
    const vertices = [];
    for (let i = 0; i < sides; i++) {
        const angle = (i / sides) * Math.PI * 2;
        const r = 0.72 + Math.random() * 0.35;
        vertices.push({ angle, r });
    }

    // Bias some asteroids toward the player's corridor so they can't camp a corner
    const targetPlayer = Math.random() < 0.38;
    const x = targetPlayer
        ? player.x + (Math.random() - 0.5) * 180
        : (Math.random() - 0.5) * 860;
    const y = targetPlayer
        ? player.y + (Math.random() - 0.5) * 120
        : -110 + Math.random() * 320;

    obstacles.push({
        type: 'asteroid',
        x: Math.max(-440, Math.min(440, x)),
        y: Math.max(-130, Math.min(200, y)),
        z: MAX_Z,
        radius: 34 + Math.random() * 34,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 2.5,
        vertices,
        hue: 15 + Math.random() * 25
    });
}

function spawnPowerup() {
    const roll = Math.random();
    const kind = roll < 0.36 ? 'gun' : (roll < 0.68 ? 'shield' : 'core');
    powerups.push({
        type: 'powerup',
        kind,
        x: (Math.random() - 0.5) * 860,
        y: -90 + Math.random() * 270,
        z: MAX_Z,
        radius: 28,
        pulse: 0
    });
}

function fireLasers() {
    const wingOffset = 28;
    const speedZ = 1850;
    lasers.push(
        { x: player.x - wingOffset, y: player.y + 4, z: player.z + 25, vz: speedZ },
        { x: player.x + wingOffset, y: player.y + 4, z: player.z + 25, vz: speedZ }
    );
    player.fireCooldown = 0.16;
}

function createExplosion(x, y, z, color, count = 18) {
    for (let i = 0; i < count; i++) {
        particles.push({
            x, y, z,
            vx: (Math.random() - 0.5) * 420,
            vy: (Math.random() - 0.5) * 420,
            vz: (Math.random() - 0.5) * 200,
            life: 0.45 + Math.random() * 0.35,
            maxLife: 0.8,
            color
        });
    }
}

// Screen Switching
function showScreen(name) {
    Object.values(screens).forEach(el => el.classList.remove('active'));
    if (name && screens[name]) screens[name].classList.add('active');
}

function updateHUD() {
    hud.score.textContent = Math.floor(score);
    hud.wave.textContent = wave;
    hud.lives.textContent = '♥'.repeat(Math.max(0, lives)) || '—';
    hud.shield.textContent = player.shield ? 'ACTIVE' : 'OFF';
    hud.shield.style.color = player.shield ? '#38bdf8' : '#94a3b8';
    if (player.gunTime > 0) {
        hud.gun.textContent = `${player.gunTime.toFixed(1)}s`;
        hud.gun.style.color = '#fb923c';
    } else {
        hud.gun.textContent = 'OFF';
        hud.gun.style.color = '#94a3b8';
    }
}

function startGame() {
    const cfg = DIFFICULTIES[selectedDifficulty];
    score = 0;
    dodged = 0;
    wave = 1;
    lives = cfg.maxLives;
    speed = cfg.baseSpeed;
    currentFov = BASE_FOV;
    spawnTimer = 0.5;
    powerupTimer = 5.5;
    shakeTime = 0;

    player.x = 0;
    player.y = 120;
    player.vx = 0;
    player.vy = 0;
    player.tilt = 0;
    player.shield = false;
    player.invuln = 0;
    player.gunTime = 0;
    player.fireCooldown = 0;

    obstacles = [];
    powerups = [];
    lasers = [];
    particles = [];
    state = 'playing';

    showScreen(null);
    updateHUD();
    syncMusic();
    lastTime = performance.now();
}

const STORAGE_KEY = 'asteroid_dodger_scores_v1';
const SEED_SCORES = [
    { name: 'mady', score: 2390, difficulty: 'Pilot', date: '22 Dec 2026' },
    { name: 'mady', score: 1809, difficulty: 'Pilot', date: '22 Dec 2026' },
    { name: 'mady', score: 418, difficulty: 'Pilot', date: '22 Dec 2026' }
];

function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[ch]));
}

function getStoredScores() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_SCORES));
            return [...SEED_SCORES];
        }
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [...SEED_SCORES];
    } catch {
        return [...SEED_SCORES];
    }
}

function saveStoredScore(name, scoreVal, difficulty) {
    const cleanName = (name || 'Anonymous').replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 14) || 'Anonymous';
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const scores = getStoredScores();
    scores.push({ name: cleanName, score: scoreVal, difficulty, date: dateStr });
    scores.sort((a, b) => b.score - a.score);
    const trimmed = scores.slice(0, 50);
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch {
        // Ignore storage quota errors
    }
    return trimmed;
}

function refreshRecordHud() {
    const top = getStoredScores()[0];
    if (top) {
        hud.record.textContent = `${top.score} (${top.name})`;
    }
}

function triggerGameOver() {
    state = 'gameover';
    const finalScore = Math.floor(score);
    document.getElementById('finalScore').textContent = finalScore;
    document.getElementById('finalDodged').textContent = dodged;
    document.getElementById('finalWave').textContent = wave;

    let rank = 'RANK C';
    if (finalScore >= 2500) rank = 'RANK S';
    else if (finalScore >= 1400) rank = 'RANK A';
    else if (finalScore >= 700) rank = 'RANK B';
    document.getElementById('rankBadge').textContent = rank;

    const statusEl = document.getElementById('saveStatus');
    showScreen('over');
    syncMusic();

    const pilotName = document.getElementById('playerName').value.trim() || 'Anonymous';
    const updated = saveStoredScore(pilotName, finalScore, DIFFICULTIES[selectedDifficulty].label);
    statusEl.textContent = 'Score saved to Galactic Leaderboard!';
    if (updated.length > 0) {
        hud.record.textContent = `${updated[0].score} (${updated[0].name})`;
    }
}

function loadLeaderboard(fromScreen) {
    previousScreen = fromScreen;
    showScreen('board');
    const tbody = document.getElementById('leaderboardBody');
    const scores = getStoredScores().slice(0, 10);
    if (scores.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5">No missions recorded yet. Be the first!</td></tr>';
        return;
    }
    tbody.innerHTML = scores.map((row, idx) => `
        <tr>
            <td>#${idx + 1}</td>
            <td>${escapeHtml(row.name)}</td>
            <td>${escapeHtml(row.difficulty)}</td>
            <td>${Number(row.score) || 0}</td>
            <td>${escapeHtml(row.date)}</td>
        </tr>
    `).join('');
}

// Update Loop
function update(dt) {
    const cfg = DIFFICULTIES[selectedDifficulty];

    // Wave & speed scaling
    score += dt * (22 + wave * 4);
    wave = 1 + Math.floor(score / 400);
    speed = cfg.baseSpeed + (wave - 1) * 58;
    // Dynamic wide-angle FOV effect as speed rises
    const targetFov = Math.max(155, BASE_FOV - Math.max(0, speed - 480) * 0.14);
    currentFov += (targetFov - currentFov) * Math.min(1, dt * 4);
    gridOffset = (gridOffset + speed * dt) % 120;

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.gunTime > 0) player.gunTime = Math.max(0, player.gunTime - dt);
    if (player.fireCooldown > 0) player.fireCooldown = Math.max(0, player.fireCooldown - dt);

    // Snappy, high-sensitivity Arrow Key Controls
    const accel = 3800;
    const maxVel = 820;
    const drag = 0.80;

    if (keys['ArrowLeft']) player.vx -= accel * dt;
    if (keys['ArrowRight']) player.vx += accel * dt;
    if (keys['ArrowUp']) player.vy -= accel * dt;
    if (keys['ArrowDown']) player.vy += accel * dt;

    player.vx *= Math.pow(drag, dt * 60);
    player.vy *= Math.pow(drag, dt * 60);
    player.vx = Math.max(-maxVel, Math.min(maxVel, player.vx));
    player.vy = Math.max(-maxVel, Math.min(maxVel, player.vy));

    player.x = Math.max(-520, Math.min(520, player.x + player.vx * dt));
    player.y = Math.max(-160, Math.min(220, player.y + player.vy * dt));
    player.tilt += ((player.vx / maxVel) * 0.52 - player.tilt) * Math.min(1, dt * 18);

    // Fire Blaster with Space when equipped
    if (keys['Space'] && player.gunTime > 0 && player.fireCooldown <= 0) {
        fireLasers();
    }

    // Move Stars
    for (const s of stars) {
        s.z -= speed * 0.85 * dt;
        if (s.z <= 1) {
            s.z = MAX_Z;
            s.x = (Math.random() - 0.5) * 2400;
            s.y = (Math.random() - 0.5) * 1400 - 150;
        }
    }

    // Spawn Asteroids & Power-ups
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
        spawnAsteroid();
        spawnTimer = Math.max(0.18, cfg.spawnRate - wave * 0.035);
    }

    powerupTimer -= dt;
    if (powerupTimer <= 0) {
        spawnPowerup();
        powerupTimer = 7 + Math.random() * 5;
    }

    // Update Asteroids & Check 3D Collision
    for (let i = obstacles.length - 1; i >= 0; i--) {
        const a = obstacles[i];
        a.z -= speed * dt;
        a.rot += a.rotSpeed * dt;

        // 3D depth band + XY radius collision check
        if (Math.abs(a.z - player.z) < 42 && player.invuln <= 0) {
            const dist = Math.hypot(a.x - player.x, a.y - player.y);
            if (dist < (a.radius + player.radius) * 0.82) {
                createExplosion(a.x, a.y, a.z, '#fb7185', 22);
                obstacles.splice(i, 1);
                shakeTime = 0.28;

                if (player.shield) {
                    player.shield = false;
                    player.invuln = 1.0;
                } else {
                    lives--;
                    player.invuln = 1.4;
                    if (lives <= 0) {
                        updateHUD();
                        triggerGameOver();
                        return;
                    }
                }
                continue;
            }
        }

        if (a.z < -120) {
            dodged++;
            score += 15;
            obstacles.splice(i, 1);
        }
    }

    // Update Power-ups
    for (let i = powerups.length - 1; i >= 0; i--) {
        const p = powerups[i];
        p.z -= speed * 0.85 * dt;
        p.pulse += dt * 6;

        if (Math.abs(p.z - player.z) < 55) {
            const dist = Math.hypot(p.x - player.x, p.y - player.y);
            if (dist < p.radius + player.radius + 14) {
                if (p.kind === 'shield') {
                    player.shield = true;
                    createExplosion(p.x, p.y, p.z, '#38bdf8', 16);
                } else if (p.kind === 'gun') {
                    player.gunTime = Math.min(15, player.gunTime + 10);
                    createExplosion(p.x, p.y, p.z, '#fb923c', 18);
                } else {
                    score += 150;
                    createExplosion(p.x, p.y, p.z, '#facc15', 16);
                }
                powerups.splice(i, 1);
                continue;
            }
        }

        if (p.z < -100) powerups.splice(i, 1);
    }

    // Update Laser Bolts & Destroy Asteroids
    for (let i = lasers.length - 1; i >= 0; i--) {
        const b = lasers[i];
        b.z += b.vz * dt;
        let hit = false;

        for (let j = obstacles.length - 1; j >= 0; j--) {
            const a = obstacles[j];
            if (Math.abs(b.z - a.z) < 85) {
                const dist = Math.hypot(b.x - a.x, b.y - a.y);
                if (dist < a.radius + 18) {
                    createExplosion(a.x, a.y, a.z, '#fb923c', 22);
                    obstacles.splice(j, 1);
                    score += 40;
                    dodged++;
                    shakeTime = Math.max(shakeTime, 0.08);
                    hit = true;
                    break;
                }
            }
        }

        if (hit || b.z > MAX_Z) lasers.splice(i, 1);
    }

    // Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
    }

    updateHUD();
}

// Drawing Functions
function drawBackgroundAndGrid() {
    // Deep space sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#030614');
    sky.addColorStop(0.36, '#0d1333');
    sky.addColorStop(1, '#04060f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Horizon glow
    const glow = ctx.createRadialGradient(VP_X, VP_Y, 10, VP_X, VP_Y, 340);
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 3D Starfield with warp-speed streaks
    const streakFactor = Math.min(1.8, speed / 540);
    for (const s of stars) {
        const p = project(s.x, s.y, s.z);
        const tail = project(s.x, s.y, s.z + 55 * streakFactor);
        const alpha = Math.max(0.12, 1 - s.z / MAX_Z);
        ctx.strokeStyle = `rgba(224, 242, 254, ${alpha})`;
        ctx.lineWidth = Math.max(1, p.scale * 2.4);
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
    }

    // 2.5D Perspective Floor Grid
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;

    // Longitudinal lines
    for (let x = -GRID_HALF_W; x <= GRID_HALF_W; x += 150) {
        const far = project(x, FLOOR_Y, MAX_Z);
        const near = project(x, FLOOR_Y, 0);
        ctx.beginPath();
        ctx.moveTo(far.x, far.y);
        ctx.lineTo(near.x, near.y);
        ctx.stroke();
    }

    // Latitudinal moving lines
    for (let z = MAX_Z - gridOffset; z > 0; z -= 120) {
        const left = project(-GRID_HALF_W, FLOOR_Y, z);
        const right = project(GRID_HALF_W, FLOOR_Y, z);
        ctx.strokeStyle = `rgba(99, 102, 241, ${Math.max(0.05, (1 - z / MAX_Z) * 0.42)})`;
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();
    }
    ctx.restore();
}

function drawAsteroid(a) {
    const p = project(a.x, a.y, a.z);
    const r = a.radius * p.scale;
    if (r < 1) return;

    // Floor shadow for 2.5D depth perception
    const sh = project(a.x, FLOOR_Y, a.z);
    ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0.08, (1 - a.z / MAX_Z) * 0.45)})`;
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, r * 0.9, r * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Asteroid body with 3D spherical lighting gradient
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a.rot);

    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    grad.addColorStop(0, `hsl(${a.hue}, 35%, 62%)`);
    grad.addColorStop(0.6, `hsl(${a.hue}, 28%, 34%)`);
    grad.addColorStop(1, `hsl(${a.hue}, 25%, 14%)`);

    ctx.fillStyle = grad;
    ctx.strokeStyle = a.z < 260 ? '#fb7185' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = a.z < 260 ? 2 : 1;

    ctx.beginPath();
    a.vertices.forEach((v, i) => {
        const vx = Math.cos(v.angle) * r * v.r;
        const vy = Math.sin(v.angle) * r * v.r;
        if (i === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
}

function drawPowerup(item) {
    const p = project(item.x, item.y, item.z);
    const r = item.radius * p.scale * (1 + Math.sin(item.pulse) * 0.12);
    const color = item.kind === 'shield' ? '#38bdf8' : (item.kind === 'gun' ? '#fb923c' : '#facc15');

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.shadowBlur = 18;
    ctx.shadowColor = color;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, r), 0, Math.PI * 2);
    ctx.fill();

    if (item.kind === 'gun') {
        // Inner crosshair/blaster glyph
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-r * 0.55, -r * 0.16, r * 1.1, r * 0.32);
        ctx.fillRect(-r * 0.16, -r * 0.55, r * 0.32, r * 1.1);
    } else {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-r * 0.25, -r * 0.25, Math.max(1, r * 0.3), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
}

function drawLasers() {
    ctx.save();
    for (const b of lasers) {
        const front = project(b.x, b.y, b.z + 70);
        const back = project(b.x, b.y, b.z);
        ctx.strokeStyle = '#fb923c';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#fb923c';
        ctx.lineWidth = Math.max(2, back.scale * 7);
        ctx.beginPath();
        ctx.moveTo(back.x, back.y);
        ctx.lineTo(front.x, front.y);
        ctx.stroke();

        ctx.strokeStyle = '#fff7ed';
        ctx.lineWidth = Math.max(1, back.scale * 2.5);
        ctx.beginPath();
        ctx.moveTo(back.x, back.y);
        ctx.lineTo(front.x, front.y);
        ctx.stroke();
    }
    ctx.restore();
}

function drawPlayerShip() {
    if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) return;

    const p = project(player.x, player.y, player.z);
    const sh = project(player.x, FLOOR_Y, player.z);
    const s = p.scale;

    // Ground shadow directly beneath character
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, 44 * s, 10 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(player.tilt);

    // Subtle energy jet glow under feet to match the high-speed corridor
    const flicker = 12 + Math.random() * 10;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.beginPath();
    ctx.moveTo(-24 * s, 38 * s);
    ctx.lineTo(-16 * s, (38 + flicker) * s);
    ctx.lineTo(-8 * s, 38 * s);
    ctx.moveTo(8 * s, 38 * s);
    ctx.lineTo(16 * s, (38 + flicker) * s);
    ctx.lineTo(24 * s, 38 * s);
    ctx.fill();

    // Draw custom character sprite (replacing the ship)
    if (characterImg.complete && characterImg.naturalWidth > 0) {
        const targetH = 104 * s;
        const aspect = characterImg.naturalWidth / characterImg.naturalHeight;
        const targetW = targetH * aspect;
        ctx.drawImage(characterImg, -targetW / 2, -targetH / 2 - 4 * s, targetW, targetH);
    } else {
        // Fallback circle while image loads
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(0, 0, 32 * s, 0, Math.PI * 2);
        ctx.fill();
    }

    // Active Side Blaster Cannons when gun power-up is equipped
    if (player.gunTime > 0) {
        ctx.fillStyle = '#fb923c';
        ctx.shadowBlur = 12;
        ctx.shadowColor = '#fb923c';
        ctx.fillRect(-46 * s, -10 * s, 7 * s, 24 * s);
        ctx.fillRect(39 * s, -10 * s, 7 * s, 24 * s);
        ctx.shadowBlur = 0;
    }

    // Active Shield Dome
    if (player.shield) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -4 * s, 58 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    }

    ctx.restore();
}

function drawParticles() {
    for (const pt of particles) {
        const p = project(pt.x, pt.y, pt.z);
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(1.5, 5 * p.scale), 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.globalAlpha = 1;
}

function render() {
    ctx.save();
    if (shakeTime > 0) {
        const mag = shakeTime * 22;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawBackgroundAndGrid();

    // Painter's Algorithm: sort all 3D objects back-to-front by Z
    const renderList = [
        ...obstacles,
        ...powerups,
        { type: 'player', z: player.z }
    ].sort((a, b) => b.z - a.z);

    for (const obj of renderList) {
        if (obj.type === 'asteroid') drawAsteroid(obj);
        else if (obj.type === 'powerup') drawPowerup(obj);
        else if (obj.type === 'player' && state !== 'menu') drawPlayerShip();
    }

    drawLasers();
    drawParticles();
    ctx.restore();
}

// Main Animation Loop
function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state === 'playing') {
        update(dt);
    } else {
        // Gentle idle starfield animation in menus
        gridOffset = (gridOffset + 180 * dt) % 120;
        for (const s of stars) {
            s.z -= 180 * dt;
            if (s.z <= 1) s.z = MAX_Z;
        }
    }

    render();
    requestAnimationFrame(loop);
}

// Keyboard Controls (Arrow Keys + Space Blaster + Pause + Music)
window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
        e.preventDefault(); // Prevent page scrolling
        keys[e.key === ' ' ? 'Space' : e.key] = true;
    }
    if (e.key.toLowerCase() === 'p') {
        if (state === 'playing') {
            state = 'paused';
            showScreen('pause');
            syncMusic();
        } else if (state === 'paused') {
            state = 'playing';
            showScreen(null);
            syncMusic();
            lastTime = performance.now();
        }
    }
    if (e.key.toLowerCase() === 'm') {
        toggleMusic();
    }
});

window.addEventListener('keyup', (e) => {
    const k = e.key === ' ' ? 'Space' : e.key;
    if (keys[k]) keys[k] = false;
});

// UI Button Events
document.querySelectorAll('.diff-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedDifficulty = btn.dataset.diff;
    });
});

document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('restartBtn').addEventListener('click', startGame);
document.getElementById('resumeBtn').addEventListener('click', () => {
    state = 'playing';
    showScreen(null);
    syncMusic();
    lastTime = performance.now();
});
document.getElementById('quitBtn').addEventListener('click', () => {
    state = 'menu';
    showScreen('start');
    syncMusic();
});
if (musicToggleBtn) {
    musicToggleBtn.addEventListener('click', toggleMusic);
}
document.getElementById('openBoardBtn').addEventListener('click', () => loadLeaderboard('start'));
document.getElementById('overBoardBtn').addEventListener('click', () => loadLeaderboard('over'));
document.getElementById('closeBoardBtn').addEventListener('click', () => showScreen(previousScreen));

// Boot
refreshRecordHud();
initStars();
lastTime = performance.now();
requestAnimationFrame(loop);
