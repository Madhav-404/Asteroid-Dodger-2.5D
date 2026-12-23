(() => {
    'use strict';

    // =========================================================================
    // NEON SYNTH-SWAMP PALETTE
    // =========================================================================
    const COLORS = {
        void: '#0B0914',
        track: '#1A103C',
        cyan: '#00F0FF',
        lime: '#39FF14',
        magenta: '#FF2A85',
        amber: '#FFB800',
        text: '#F8FAFC'
    };

    // =========================================================================
    // DOM ELEMENTS
    // =========================================================================
    const wrapper = document.querySelector('.game-wrapper');
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');

    const screens = {
        start: document.getElementById('startScreen'),
        pause: document.getElementById('pauseScreen'),
        over: document.getElementById('gameOverScreen'),
        board: document.getElementById('leaderboardScreen')
    };

    const hud = {
        score: document.getElementById('scoreVal'),
        combo: document.getElementById('comboVal'),
        lives: document.getElementById('livesVal'),
        shield: document.getElementById('shieldVal'),
        nitroFill: document.getElementById('nitroFill'),
        highScore: document.getElementById('highScoreVal'),
        muteBtn: document.getElementById('muteBtn'),
        pauseBtn: document.getElementById('pauseBtn'),
        touchBoostPct: document.getElementById('touchBoostPct')
    };

    const touchLeftBtn = document.getElementById('touchLeftBtn');
    const touchRightBtn = document.getElementById('touchRightBtn');
    const touchBoostBtn = document.getElementById('touchBoostBtn');

    // =========================================================================
    // RESPONSIVE 2.5D PERSPECTIVE SETUP
    // =========================================================================
    let W = window.innerWidth;
    let H = window.innerHeight;
    let DPR = Math.min(window.devicePixelRatio || 1, 2);
    let VP_X = W / 2;
    let VP_Y = H * 0.36;
    const BASE_FOV = 225;
    let currentFov = BASE_FOV;
    const FLOOR_Y = 250;
    const MAX_Z = 1650;
    const TRACK_HALF_W = 540;
    const GRID_HALF_W = 1450;

    function resizeCanvas() {
        W = window.innerWidth;
        H = window.innerHeight;
        DPR = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.max(1, Math.floor(W * DPR));
        canvas.height = Math.max(1, Math.floor(H * DPR));
        canvas.style.width = `${W}px`;
        canvas.style.height = `${H}px`;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

        const isPortrait = H > W;
        VP_X = W / 2;
        VP_Y = H * (isPortrait ? 0.34 : 0.37);
    }

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 80));
    resizeCanvas();

    function project(x, y, z) {
        const safeZ = Math.max(z, -currentFov + 12);
        const viewportScale = Math.min(W * 1.15, H * 1.55) / 860;
        const scale = (currentFov / (currentFov + safeZ)) * viewportScale;
        return {
            x: VP_X + x * scale,
            y: VP_Y + y * scale,
            scale
        };
    }

    // =========================================================================
    // AUDIO: WEB AUDIO API SFX + LOOPING MUSIC.MP3
    // =========================================================================
    let audioCtx = null;
    let audioMuted = false;

    const bgMusic = new Audio('music.mp3');
    bgMusic.loop = true;
    bgMusic.volume = 0.45;
    bgMusic.preload = 'metadata';

    function ensureAudioContext() {
        if (audioCtx) {
            if (audioCtx.state === 'suspended') {
                audioCtx.resume().catch(() => {});
            }
            return audioCtx;
        }
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return null;
        try {
            audioCtx = new AudioCtor();
        } catch {
            audioCtx = null;
        }
        return audioCtx;
    }

    function playTone(type, startFreq, endFreq, duration, volume = 0.14, delay = 0) {
        if (audioMuted) return;
        const ac = ensureAudioContext();
        if (!ac) return;
        try {
            const now = ac.currentTime + delay;
            const osc = ac.createOscillator();
            const gain = ac.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(Math.max(40, startFreq), now);
            osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(volume, now + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain);
            gain.connect(ac.destination);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        } catch {
            // Ignore audio scheduling errors
        }
    }

    const sfx = {
        collect(combo) {
            const base = 520 + Math.min(combo, 10) * 55;
            playTone('triangle', base, base * 1.45, 0.11, 0.14);
            playTone('sine', base * 1.5, base * 2.0, 0.12, 0.1, 0.05);
        },
        nearMiss() {
            playTone('sawtooth', 320, 740, 0.14, 0.08);
            playTone('triangle', 880, 1180, 0.12, 0.1, 0.04);
        },
        boost() {
            playTone('sawtooth', 140, 480, 0.28, 0.11);
            playTone('sine', 280, 620, 0.32, 0.08, 0.03);
        },
        shieldUp() {
            playTone('sine', 420, 840, 0.18, 0.12);
            playTone('triangle', 630, 1050, 0.22, 0.09, 0.07);
        },
        shieldPop() {
            playTone('triangle', 680, 160, 0.24, 0.16);
            playTone('square', 220, 90, 0.16, 0.08, 0.02);
        },
        smash() {
            playTone('sawtooth', 260, 75, 0.16, 0.12);
            playTone('triangle', 520, 820, 0.09, 0.08, 0.03);
        },
        crash() {
            playTone('sawtooth', 180, 42, 0.38, 0.18);
            playTone('square', 110, 38, 0.32, 0.1, 0.02);
        },
        newRecord() {
            playTone('triangle', 523, 523, 0.1, 0.12, 0);
            playTone('triangle', 659, 659, 0.1, 0.12, 0.1);
            playTone('triangle', 784, 1046, 0.26, 0.14, 0.2);
        }
    };

    function syncMusic() {
        if (!audioMuted && state === 'playing') {
            bgMusic.play().catch(() => {
                // Autoplay may require gesture or file may not exist in some environments
            });
        } else {
            bgMusic.pause();
        }
    }

    function toggleAudio() {
        audioMuted = !audioMuted;
        if (hud.muteBtn) {
            hud.muteBtn.textContent = audioMuted ? '🔇' : '🔊';
            hud.muteBtn.classList.toggle('muted', audioMuted);
        }
        if (!audioMuted) ensureAudioContext();
        syncMusic();
    }

    // =========================================================================
    // CHARACTER SPRITE (optional PNG on top of hover-bike + crisp vector fallback)
    // =========================================================================
    const characterImg = new Image();
    characterImg.src = 'character.png';

    // =========================================================================
    // DIFFICULTY & PERSISTENCE
    // =========================================================================
    const DIFFICULTIES = {
        cadet: { baseSpeed: 460, spawnRate: 0.72, maxLives: 4, label: 'Cadet' },
        pilot: { baseSpeed: 590, spawnRate: 0.54, maxLives: 3, label: 'Rider' },
        ace:   { baseSpeed: 730, spawnRate: 0.40, maxLives: 2, label: 'Turbo' }
    };

    const HIGH_SCORE_KEY = 'crazy_frog_rider_highscore_v1';
    const SCORES_KEY = 'crazy_frog_rider_scores_v1';

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, ch => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[ch]));
    }

    function getHighScore() {
        try {
            const raw = localStorage.getItem(HIGH_SCORE_KEY);
            const val = Number(raw);
            if (Number.isFinite(val) && val > 0) return Math.floor(val);
            const list = getStoredScores();
            return list.length > 0 ? Math.floor(Number(list[0].score) || 0) : 0;
        } catch {
            return 0;
        }
    }

    function setHighScore(val) {
        try {
            localStorage.setItem(HIGH_SCORE_KEY, String(Math.floor(val)));
        } catch {
            // Ignore storage quota errors
        }
    }

    function getStoredScores() {
        try {
            const raw = localStorage.getItem(SCORES_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    }

    function saveStoredScore(name, scoreVal, difficulty) {
        const cleanName = (name || 'FrogRider').replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 14) || 'FrogRider';
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const scores = getStoredScores();
        scores.push({ name: cleanName, score: scoreVal, difficulty, date: dateStr });
        scores.sort((a, b) => b.score - a.score);
        const trimmed = scores.slice(0, 50);
        try {
            localStorage.setItem(SCORES_KEY, JSON.stringify(trimmed));
        } catch {
            // Ignore storage quota errors
        }
        return trimmed;
    }

    // =========================================================================
    // GAME STATE
    // =========================================================================
    let selectedDifficulty = 'pilot';
    let previousScreen = 'start';
    let state = 'menu'; // menu | playing | paused | gameover

    let lastTime = 0;
    let score = 0;
    let highScore = getHighScore();
    let beatHighThisRun = false;
    let wave = 1;
    let lives = 3;
    let speed = 590;
    let gridOffset = 0;

    // Gameplay counters
    let fliesCollected = 0;
    let nearMissCount = 0;
    let combo = 1;
    let maxCombo = 1;
    let comboTimer = 0;
    const COMBO_DURATION = 3.8;

    // Timers & Juice
    let spawnTimer = 0.5;
    let flyTimer = 1.4;
    let powerupTimer = 6.0;
    let shakeTime = 0;
    let shakeStrength = 0;
    let screenFlash = 0;
    let screenFlashColor = COLORS.cyan;
    let trailTimer = 0;
    let gameClock = 0;

    // Player Frog Hover-Bike State
    const player = {
        x: 0,
        y: 125,
        z: 90,
        vx: 0,
        vy: 0,
        tilt: 0,
        radius: 32,
        shield: false,
        invuln: 0,
        nitroFuel: 100,
        nitroSurge: 0, // timer from Nitro Boost power-up (invincible + surge)
        boosting: false
    };

    // World Entities
    let stars = [];
    let obstacles = [];
    let flies = [];
    let powerups = [];
    let particles = [];
    let popups = [];
    let speedLines = [];

    // Input State
    const keys = {};
    const touchSteer = { left: false, right: false, boost: false };
    let activeDragId = null;
    let lastDragX = 0;
    let lastDragY = 0;

    function detectTouchUI() {
        const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
        if (coarse || 'ontouchstart' in window || navigator.maxTouchPoints > 0) {
            wrapper.classList.add('is-touch');
        }
    }
    detectTouchUI();

    // =========================================================================
    // ENTITY INITIALIZATION & SPAWNERS
    // =========================================================================
    function initStars() {
        stars = [];
        for (let i = 0; i < 110; i++) {
            stars.push({
                x: (Math.random() - 0.5) * 2600,
                y: -1100 + Math.random() * 1150,
                z: Math.random() * MAX_Z
            });
        }
    }

    function initSpeedLines() {
        speedLines = [];
        for (let i = 0; i < 28; i++) {
            speedLines.push({
                angle: Math.random() * Math.PI * 2,
                dist: 0.25 + Math.random() * 0.6,
                len: 40 + Math.random() * 110,
                speed: 1.4 + Math.random() * 1.4
            });
        }
    }

    function spawnObstacle() {
        const isAmber = Math.random() < 0.45;
        const targetPlayer = Math.random() < 0.40;
        const rawX = targetPlayer
            ? player.x + (Math.random() - 0.5) * 210
            : (Math.random() - 0.5) * (TRACK_HALF_W * 1.75);
        const rawY = targetPlayer
            ? player.y + (Math.random() - 0.5) * 110
            : -95 + Math.random() * 290;

        obstacles.push({
            kind: isAmber ? 'mine' : 'pylon',
            color: isAmber ? COLORS.amber : COLORS.magenta,
            x: Math.max(-TRACK_HALF_W + 40, Math.min(TRACK_HALF_W - 40, rawX)),
            y: Math.max(-120, Math.min(205, rawY)),
            z: MAX_Z,
            radius: isAmber ? 34 + Math.random() * 18 : 30 + Math.random() * 20,
            rot: Math.random() * Math.PI * 2,
            rotSpeed: (Math.random() - 0.5) * (isAmber ? 3.2 : 1.1),
            nearMissAwarded: false
        });
    }

    function spawnGoldenFlyCluster() {
        const count = Math.random() < 0.45 ? 3 : 1;
        const baseX = (Math.random() - 0.5) * (TRACK_HALF_W * 1.55);
        const baseY = -65 + Math.random() * 235;
        for (let i = 0; i < count; i++) {
            flies.push({
                x: Math.max(-TRACK_HALF_W + 60, Math.min(TRACK_HALF_W - 60, baseX + (i - (count - 1) / 2) * 85)),
                y: baseY + Math.sin(i) * 18,
                z: MAX_Z + i * 110,
                radius: 22,
                phase: Math.random() * Math.PI * 2
            });
        }
    }

    function spawnPowerup() {
        const kind = Math.random() < 0.5 ? 'shield' : 'nitro';
        powerups.push({
            kind,
            x: (Math.random() - 0.5) * (TRACK_HALF_W * 1.5),
            y: -60 + Math.random() * 230,
            z: MAX_Z,
            radius: 28,
            pulse: 0
        });
    }

    function spawnBurst(x, y, z, color, count = 18, spread = 420) {
        if (particles.length > 220) {
            particles.splice(0, particles.length - 180);
        }
        for (let i = 0; i < count; i++) {
            particles.push({
                x, y, z,
                vx: (Math.random() - 0.5) * spread,
                vy: (Math.random() - 0.5) * spread,
                vz: (Math.random() - 0.5) * 260,
                life: 0.35 + Math.random() * 0.38,
                maxLife: 0.73,
                size: 3 + Math.random() * 4,
                color
            });
        }
    }

    function addPopup(text, x, y, color = COLORS.lime, scale = 1) {
        popups.push({
            text,
            x,
            y,
            vy: -78,
            life: 0.95,
            maxLife: 0.95,
            color,
            scale
        });
    }

    function triggerShake(duration, strength = 18) {
        shakeTime = Math.max(shakeTime, duration);
        shakeStrength = Math.max(shakeStrength, strength);
    }

    function triggerFlash(color, intensity = 0.28) {
        screenFlashColor = color;
        screenFlash = Math.max(screenFlash, intensity);
    }

    // =========================================================================
    // UI & STATE TRANSITIONS
    // =========================================================================
    function showScreen(name) {
        Object.values(screens).forEach(el => el.classList.remove('active'));
        if (name && screens[name]) screens[name].classList.add('active');
        wrapper.classList.toggle('game-playing', state === 'playing');
    }

    function updateHUD() {
        const displayScore = Math.floor(score);
        if (displayScore > highScore) {
            highScore = displayScore;
            if (!beatHighThisRun && state === 'playing' && displayScore > 50) {
                beatHighThisRun = true;
                sfx.newRecord();
                addPopup('NEW HIGH SCORE!', W / 2, H * 0.28, COLORS.amber, 1.25);
            }
        }

        hud.score.textContent = displayScore;
        hud.combo.textContent = `x${combo}`;
        hud.combo.style.color = combo >= 5 ? COLORS.amber : (combo >= 2 ? COLORS.lime : COLORS.cyan);
        hud.lives.textContent = '♥'.repeat(Math.max(0, lives)) || '—';
        hud.shield.textContent = player.shield ? 'ACTIVE' : 'OFF';
        hud.shield.style.color = player.shield ? COLORS.cyan : '#94A3B8';
        hud.highScore.textContent = highScore;

        const fuelPct = Math.round(player.nitroFuel);
        hud.nitroFill.style.width = `${fuelPct}%`;
        hud.nitroFill.classList.toggle('active', player.boosting);
        if (hud.touchBoostPct) {
            hud.touchBoostPct.textContent = player.nitroSurge > 0
                ? `${player.nitroSurge.toFixed(1)}s`
                : `${fuelPct}%`;
        }
    }

    function startGame() {
        ensureAudioContext();
        const cfg = DIFFICULTIES[selectedDifficulty];

        score = 0;
        beatHighThisRun = false;
        wave = 1;
        lives = cfg.maxLives;
        speed = cfg.baseSpeed;
        currentFov = BASE_FOV;

        fliesCollected = 0;
        nearMissCount = 0;
        combo = 1;
        maxCombo = 1;
        comboTimer = 0;

        spawnTimer = 0.55;
        flyTimer = 1.1;
        powerupTimer = 5.5;
        shakeTime = 0;
        shakeStrength = 0;
        screenFlash = 0;
        trailTimer = 0;

        player.x = 0;
        player.y = 125;
        player.vx = 0;
        player.vy = 0;
        player.tilt = 0;
        player.shield = false;
        player.invuln = 0;
        player.nitroFuel = 100;
        player.nitroSurge = 0;
        player.boosting = false;

        obstacles = [];
        flies = [];
        powerups = [];
        particles = [];
        popups = [];

        state = 'playing';
        showScreen(null);
        updateHUD();

        try {
            bgMusic.currentTime = 0;
        } catch {
            // Ignore seek before metadata loaded
        }
        syncMusic();
        lastTime = performance.now();
    }

    function togglePause() {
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

    function goHome() {
        state = 'menu';
        player.boosting = false;
        showScreen('start');
        syncMusic();
    }

    function triggerGameOver() {
        state = 'gameover';
        player.boosting = false;
        const finalScore = Math.floor(score);
        if (finalScore >= highScore) {
            highScore = finalScore;
            setHighScore(highScore);
        }

        document.getElementById('finalScore').textContent = finalScore;
        document.getElementById('finalHighScore').textContent = highScore;
        document.getElementById('finalFlies').textContent = fliesCollected;
        document.getElementById('finalNearMiss').textContent = nearMissCount;
        document.getElementById('finalCombo').textContent = `x${maxCombo}`;
        document.getElementById('finalWave').textContent = wave;

        const recordBanner = document.getElementById('newRecordBanner');
        recordBanner.classList.toggle('hidden', !beatHighThisRun);

        let rank = 'RANK C';
        if (finalScore >= 4000) rank = 'RANK S';
        else if (finalScore >= 2200) rank = 'RANK A';
        else if (finalScore >= 1000) rank = 'RANK B';
        document.getElementById('rankBadge').textContent = rank;

        const riderName = document.getElementById('playerName').value.trim() || 'FrogRider';
        saveStoredScore(riderName, finalScore, DIFFICULTIES[selectedDifficulty].label);
        document.getElementById('saveStatus').textContent = 'Score saved to local leaderboard!';

        showScreen('over');
        updateHUD();
        syncMusic();
    }

    function loadLeaderboard(fromScreen) {
        previousScreen = fromScreen;
        showScreen('board');
        const tbody = document.getElementById('leaderboardBody');
        const scores = getStoredScores().slice(0, 10);
        if (scores.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5">No rides recorded yet. Hit the synth-swamp!</td></tr>';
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

    // =========================================================================
    // SIMULATION UPDATE LOOP
    // =========================================================================
    function update(dt) {
        const cfg = DIFFICULTIES[selectedDifficulty];
        gameClock += dt;

        // Combo decay
        if (combo > 1) {
            comboTimer -= dt;
            if (comboTimer <= 0) {
                combo = 1;
                comboTimer = 0;
            }
        }

        // Nitro Boost handling (power-up surge OR manual Space / touch boost)
        const wasBoosting = player.boosting;
        const wantsManualBoost = Boolean(keys['Space'] || touchSteer.boost);
        if (player.nitroSurge > 0) {
            player.nitroSurge = Math.max(0, player.nitroSurge - dt);
            player.nitroFuel = 100;
            player.boosting = true;
        } else if (wantsManualBoost && player.nitroFuel > 1) {
            player.nitroFuel = Math.max(0, player.nitroFuel - 42 * dt);
            player.boosting = true;
        } else {
            player.boosting = false;
            player.nitroFuel = Math.min(100, player.nitroFuel + 7.5 * dt);
        }

        if (player.boosting && !wasBoosting) {
            sfx.boost();
            triggerFlash(COLORS.lime, 0.16);
        }

        // Score, Wave & Dynamic FOV Speed Warp
        const boostMult = player.boosting ? 1.55 : 1.0;
        wave = 1 + Math.floor(score / 650);
        const baseTargetSpeed = cfg.baseSpeed + (wave - 1) * 58;
        speed = baseTargetSpeed * boostMult;
        score += dt * (24 + wave * 4) * (player.boosting ? 1.5 : 1.0);

        const targetFov = Math.max(135, BASE_FOV - Math.max(0, speed - 480) * 0.13 - (player.boosting ? 22 : 0));
        currentFov += (targetFov - currentFov) * Math.min(1, dt * 6);
        gridOffset = (gridOffset + speed * dt) % 120;

        if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
        if (screenFlash > 0) screenFlash = Math.max(0, screenFlash - dt * 1.4);
        if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

        // Snappy Desktop Steering (WASD + Arrow Keys + Touch Buttons)
        const accel = 4100;
        const maxVel = 860;
        const drag = 0.79;

        const moveLeft = keys['ArrowLeft'] || keys['KeyA'] || touchSteer.left;
        const moveRight = keys['ArrowRight'] || keys['KeyD'] || touchSteer.right;
        const moveUp = keys['ArrowUp'] || keys['KeyW'];
        const moveDown = keys['ArrowDown'] || keys['KeyS'];

        if (moveLeft) player.vx -= accel * dt;
        if (moveRight) player.vx += accel * dt;
        if (moveUp) player.vy -= accel * dt;
        if (moveDown) player.vy += accel * dt;

        player.vx *= Math.pow(drag, dt * 60);
        player.vy *= Math.pow(drag, dt * 60);
        player.vx = Math.max(-maxVel, Math.min(maxVel, player.vx));
        player.vy = Math.max(-maxVel, Math.min(maxVel, player.vy));

        player.x = Math.max(-TRACK_HALF_W + 40, Math.min(TRACK_HALF_W - 40, player.x + player.vx * dt));
        player.y = Math.max(-135, Math.min(210, player.y + player.vy * dt));
        const targetTilt = Math.max(-0.55, Math.min(0.55, (player.vx / maxVel) * 0.56));
        player.tilt += (targetTilt - player.tilt) * Math.min(1, dt * 18);

        // Hover-bike continuous cyan thruster trail
        trailTimer -= dt;
        if (trailTimer <= 0 && particles.length < 220) {
            trailTimer = player.boosting ? 0.012 : 0.028;
            const spreadX = 16;
            particles.push({
                x: player.x - spreadX + (Math.random() - 0.5) * 6,
                y: player.y + 22,
                z: player.z - 12,
                vx: (Math.random() - 0.5) * 40,
                vy: (Math.random() - 0.5) * 30,
                vz: -speed * 0.45,
                life: player.boosting ? 0.28 : 0.22,
                maxLife: 0.28,
                size: player.boosting ? 5.5 : 3.5,
                color: player.boosting && Math.random() < 0.5 ? COLORS.lime : COLORS.cyan
            });
            particles.push({
                x: player.x + spreadX + (Math.random() - 0.5) * 6,
                y: player.y + 22,
                z: player.z - 12,
                vx: (Math.random() - 0.5) * 40,
                vy: (Math.random() - 0.5) * 30,
                vz: -speed * 0.45,
                life: player.boosting ? 0.28 : 0.22,
                maxLife: 0.28,
                size: player.boosting ? 5.5 : 3.5,
                color: COLORS.cyan
            });
        }

        // Move Stars
        for (const s of stars) {
            s.z -= speed * 0.85 * dt;
            if (s.z <= 1) {
                s.z = MAX_Z;
                s.x = (Math.random() - 0.5) * 2600;
                s.y = -1100 + Math.random() * 1150;
            }
        }

        // Spawners
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
            spawnObstacle();
            const minRate = player.boosting ? 0.14 : 0.19;
            spawnTimer = Math.max(minRate, cfg.spawnRate - wave * 0.032) / (player.boosting ? 1.25 : 1);
        }

        flyTimer -= dt;
        if (flyTimer <= 0) {
            spawnGoldenFlyCluster();
            flyTimer = 2.0 + Math.random() * 1.6;
        }

        powerupTimer -= dt;
        if (powerupTimer <= 0) {
            spawnPowerup();
            powerupTimer = 7.5 + Math.random() * 4.5;
        }

        // Update Obstacles: Collision, Nitro Smash & Near-Miss Bonus
        for (let i = obstacles.length - 1; i >= 0; i--) {
            const a = obstacles[i];
            a.z -= speed * dt;
            a.rot += a.rotSpeed * dt;

            const hitRadius = (a.radius + player.radius) * 0.78;
            if (Math.abs(a.z - player.z) < 44) {
                const dist = Math.hypot(a.x - player.x, a.y - player.y);
                if (dist < hitRadius) {
                    if (player.boosting) {
                        // Nitro Boost smashes right through obstacles!
                        spawnBurst(a.x, a.y, a.z, a.color, 22, 520);
                        obstacles.splice(i, 1);
                        const bonus = 75 * combo;
                        score += bonus;
                        triggerShake(0.14, 14);
                        sfx.smash();
                        const sp = project(a.x, a.y, player.z);
                        addPopup(`+${bonus} SMASH!`, sp.x, sp.y - 20, COLORS.lime, 1.05);
                        continue;
                    }
                    if (player.invuln <= 0) {
                        spawnBurst(a.x, a.y, a.z, a.color, 26, 520);
                        obstacles.splice(i, 1);

                        if (player.shield) {
                            player.shield = false;
                            player.invuln = 1.15;
                            triggerShake(0.24, 18);
                            triggerFlash(COLORS.cyan, 0.3);
                            sfx.shieldPop();
                            const sp = project(player.x, player.y, player.z);
                            addPopup('SHIELD POPPED!', sp.x, sp.y - 36, COLORS.cyan, 1.05);
                        } else {
                            lives--;
                            combo = 1;
                            comboTimer = 0;
                            player.invuln = 1.45;
                            triggerShake(0.36, 26);
                            triggerFlash(COLORS.magenta, 0.38);
                            sfx.crash();
                            if (lives <= 0) {
                                updateHUD();
                                triggerGameOver();
                                return;
                            }
                        }
                        continue;
                    }
                }
            }

            // Near-miss detection as obstacle passes player plane
            if (!a.nearMissAwarded && a.z < player.z - 16) {
                a.nearMissAwarded = true;
                const dist = Math.hypot(a.x - player.x, a.y - player.y);
                if (dist >= hitRadius && dist < hitRadius + 95) {
                    nearMissCount++;
                    const bonus = 50 * combo;
                    score += bonus;
                    player.nitroFuel = Math.min(100, player.nitroFuel + 12);
                    triggerFlash(COLORS.cyan, 0.14);
                    spawnBurst(player.x, player.y, player.z, COLORS.cyan, 10, 260);
                    sfx.nearMiss();
                    const sp = project(player.x, player.y, player.z);
                    addPopup(
                        combo > 1 ? `+${bonus} NEAR MISS!` : '+50 NEAR MISS!',
                        Math.max(90, Math.min(W - 90, sp.x)),
                        Math.max(90, sp.y - 54),
                        COLORS.lime,
                        1.1
                    );
                }
            }

            if (a.z < -120) {
                score += 10;
                obstacles.splice(i, 1);
            }
        }

        // Update Golden Flies & Combo System
        for (let i = flies.length - 1; i >= 0; i--) {
            const f = flies[i];
            f.z -= speed * 0.92 * dt;
            f.phase += dt * 14;
            const hoverY = f.y + Math.sin(f.phase * 0.45) * 14;

            if (Math.abs(f.z - player.z) < 62) {
                const dist = Math.hypot(f.x - player.x, hoverY - player.y);
                if (dist < f.radius + player.radius + 18) {
                    fliesCollected++;
                    combo = Math.min(10, combo + 1);
                    maxCombo = Math.max(maxCombo, combo);
                    comboTimer = COMBO_DURATION;
                    const pts = 25 * combo;
                    score += pts;
                    player.nitroFuel = Math.min(100, player.nitroFuel + 18);
                    spawnBurst(f.x, hoverY, f.z, COLORS.amber, 16, 360);
                    sfx.collect(combo);
                    const sp = project(f.x, hoverY, player.z);
                    addPopup(
                        combo > 1 ? `+${pts} x${combo}` : `+${pts}`,
                        Math.max(70, Math.min(W - 70, sp.x)),
                        Math.max(85, sp.y - 26),
                        COLORS.amber,
                        1.0 + Math.min(0.25, combo * 0.025)
                    );
                    flies.splice(i, 1);
                    continue;
                }
            }

            if (f.z < -100) flies.splice(i, 1);
        }

        // Update Power-Ups (Bubble Shield & Nitro Boost)
        for (let i = powerups.length - 1; i >= 0; i--) {
            const p = powerups[i];
            p.z -= speed * 0.85 * dt;
            p.pulse += dt * 6;

            if (Math.abs(p.z - player.z) < 60) {
                const dist = Math.hypot(p.x - player.x, p.y - player.y);
                if (dist < p.radius + player.radius + 16) {
                    const sp = project(p.x, p.y, player.z);
                    if (p.kind === 'shield') {
                        player.shield = true;
                        spawnBurst(p.x, p.y, p.z, COLORS.cyan, 20, 400);
                        triggerFlash(COLORS.cyan, 0.2);
                        sfx.shieldUp();
                        addPopup('BUBBLE SHIELD!', sp.x, sp.y - 32, COLORS.cyan, 1.15);
                    } else {
                        player.nitroSurge = Math.max(player.nitroSurge, 4.0);
                        player.nitroFuel = 100;
                        spawnBurst(p.x, p.y, p.z, COLORS.lime, 24, 460);
                        triggerFlash(COLORS.lime, 0.24);
                        sfx.boost();
                        addPopup('NITRO BOOST!', sp.x, sp.y - 32, COLORS.lime, 1.2);
                    }
                    powerups.splice(i, 1);
                    continue;
                }
            }

            if (p.z < -100) powerups.splice(i, 1);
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

        // Update Floating Popups
        for (let i = popups.length - 1; i >= 0; i--) {
            const pop = popups[i];
            pop.y += pop.vy * dt;
            pop.life -= dt;
            if (pop.life <= 0) popups.splice(i, 1);
        }

        updateHUD();
    }

    // =========================================================================
    // RENDERING — NEON SYNTH-SWAMP 2.5D
    // =========================================================================
    function drawBackgroundAndGrid() {
        // Void sky gradient
        const sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, COLORS.void);
        sky.addColorStop(0.36, '#170E36');
        sky.addColorStop(1, COLORS.void);
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, W, H);

        // Synth-swamp horizon glow
        const horizonGlow = ctx.createRadialGradient(VP_X, VP_Y, 12, VP_X, VP_Y, Math.max(W, H) * 0.42);
        horizonGlow.addColorStop(0, 'rgba(0, 240, 255, 0.22)');
        horizonGlow.addColorStop(0.45, 'rgba(255, 42, 133, 0.10)');
        horizonGlow.addColorStop(1, 'rgba(11, 9, 20, 0)');
        ctx.fillStyle = horizonGlow;
        ctx.fillRect(0, 0, W, H);

        // Stylized synthwave sun/moon ring on horizon
        const sunR = Math.min(W, H) * 0.12;
        ctx.save();
        const sunGrad = ctx.createLinearGradient(VP_X, VP_Y - sunR, VP_X, VP_Y + sunR * 0.4);
        sunGrad.addColorStop(0, 'rgba(57, 255, 20, 0.28)');
        sunGrad.addColorStop(0.6, 'rgba(0, 240, 255, 0.16)');
        sunGrad.addColorStop(1, 'rgba(255, 42, 133, 0.0)');
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(VP_X, VP_Y, sunR, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Track floor fill (#1A103C)
        const floorLeft = project(-GRID_HALF_W, FLOOR_Y, 0);
        const floorRight = project(GRID_HALF_W, FLOOR_Y, 0);
        const floorFarL = project(-GRID_HALF_W, FLOOR_Y, MAX_Z);
        const floorFarR = project(GRID_HALF_W, FLOOR_Y, MAX_Z);
        ctx.fillStyle = COLORS.track;
        ctx.beginPath();
        ctx.moveTo(floorFarL.x, floorFarL.y);
        ctx.lineTo(floorFarR.x, floorFarR.y);
        ctx.lineTo(floorRight.x, floorRight.y);
        ctx.lineTo(floorLeft.x, floorLeft.y);
        ctx.closePath();
        ctx.fill();

        // Stars with speed streak lines
        const streakFactor = Math.min(2.4, (speed / 560) * (player.boosting ? 1.55 : 1));
        for (const s of stars) {
            const p = project(s.x, s.y, s.z);
            const tail = project(s.x, s.y, s.z + 55 * streakFactor);
            const alpha = Math.max(0.14, 1 - s.z / MAX_Z);
            ctx.strokeStyle = player.boosting && s.z < 700
                ? `rgba(57, 255, 20, ${alpha * 0.85})`
                : `rgba(0, 240, 255, ${alpha * 0.72})`;
            ctx.lineWidth = Math.max(1, p.scale * 2.2);
            ctx.beginPath();
            ctx.moveTo(tail.x, tail.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        }

        // 2.5D Perspective Grid Lines (#00F0FF glow)
        ctx.save();
        for (let x = -GRID_HALF_W; x <= GRID_HALF_W; x += 150) {
            const isRail = Math.abs(Math.abs(x) - TRACK_HALF_W) < 80;
            const far = project(x, FLOOR_Y, MAX_Z);
            const near = project(x, FLOOR_Y, 0);
            ctx.strokeStyle = isRail ? 'rgba(57, 255, 20, 0.42)' : 'rgba(0, 240, 255, 0.25)';
            ctx.lineWidth = isRail ? 2 : 1;
            ctx.beginPath();
            ctx.moveTo(far.x, far.y);
            ctx.lineTo(near.x, near.y);
            ctx.stroke();
        }

        for (let z = MAX_Z - gridOffset; z > 0; z -= 120) {
            const left = project(-GRID_HALF_W, FLOOR_Y, z);
            const right = project(GRID_HALF_W, FLOOR_Y, z);
            const fade = Math.max(0.06, (1 - z / MAX_Z) * 0.5);
            ctx.strokeStyle = player.boosting
                ? `rgba(57, 255, 20, ${fade * 0.85})`
                : `rgba(0, 240, 255, ${fade})`;
            ctx.lineWidth = z < 450 ? 1.8 : 1;
            ctx.beginPath();
            ctx.moveTo(left.x, left.y);
            ctx.lineTo(right.x, right.y);
            ctx.stroke();
        }

        // Glowing horizon divider line
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, VP_Y);
        ctx.lineTo(W, VP_Y);
        ctx.stroke();
        ctx.restore();
    }

    function drawObstacle(o) {
        const p = project(o.x, o.y, o.z);
        const r = o.radius * p.scale;
        if (r < 1.2) return;

        // Ground shadow/reflection
        const sh = project(o.x, FLOOR_Y, o.z);
        const alpha = Math.max(0.12, 1 - o.z / MAX_Z);
        ctx.fillStyle = o.kind === 'mine'
            ? `rgba(255, 184, 0, ${alpha * 0.25})`
            : `rgba(255, 42, 133, ${alpha * 0.28})`;
        ctx.beginPath();
        ctx.ellipse(sh.x, sh.y, r * 0.95, r * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(p.x, p.y);
        const nearDanger = o.z < 300;
        ctx.shadowBlur = nearDanger ? 20 : 10;
        ctx.shadowColor = o.color;

        if (o.kind === 'pylon') {
            // Hot Magenta Neon Hex Hazard Barrier
            ctx.rotate(o.rot * 0.35);
            ctx.fillStyle = '#2A0826';
            ctx.strokeStyle = COLORS.magenta;
            ctx.lineWidth = nearDanger ? 3 : 2;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const ang = (i / 6) * Math.PI * 2;
                const vx = Math.cos(ang) * r;
                const vy = Math.sin(ang) * r * 1.08;
                if (i === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Glowing inner chevron core
            ctx.fillStyle = COLORS.magenta;
            ctx.beginPath();
            for (let i = 0; i < 6; i++) {
                const ang = (i / 6) * Math.PI * 2;
                const vx = Math.cos(ang) * r * 0.42;
                const vy = Math.sin(ang) * r * 0.45;
                if (i === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.fill();
        } else {
            // Hazard Amber Rotating Spike Drone / Mine
            ctx.rotate(o.rot);
            ctx.fillStyle = '#2C1B05';
            ctx.strokeStyle = COLORS.amber;
            ctx.lineWidth = nearDanger ? 3 : 2;
            ctx.beginPath();
            const spikes = 8;
            for (let i = 0; i < spikes; i++) {
                const outer = i % 2 === 0;
                const rad = outer ? r * 1.12 : r * 0.56;
                const ang = (i / spikes) * Math.PI * 2;
                const vx = Math.cos(ang) * rad;
                const vy = Math.sin(ang) * rad;
                if (i === 0) ctx.moveTo(vx, vy);
                else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = COLORS.amber;
            ctx.beginPath();
            ctx.arc(0, 0, Math.max(2, r * 0.28), 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    function drawGoldenFly(f) {
        const hoverY = f.y + Math.sin(f.phase * 0.45) * 14;
        const p = project(f.x, hoverY, f.z);
        const r = f.radius * p.scale;
        if (r < 1.2) return;

        // Fluttering wings
        const wingFlap = Math.sin(f.phase * 2.2) * 0.45;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.shadowBlur = 16;
        ctx.shadowColor = COLORS.amber;

        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.save();
        ctx.rotate(-0.4 + wingFlap);
        ctx.beginPath();
        ctx.ellipse(-r * 0.7, -r * 0.25, r * 0.75, r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.rotate(0.4 - wingFlap);
        ctx.beginPath();
        ctx.ellipse(r * 0.7, -r * 0.25, r * 0.75, r * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Glowing golden body
        ctx.fillStyle = COLORS.amber;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, r * 0.62), 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFF7D6';
        ctx.beginPath();
        ctx.arc(-r * 0.16, -r * 0.18, Math.max(1, r * 0.22), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }

    function drawPowerup(item) {
        const p = project(item.x, item.y, item.z);
        const r = item.radius * p.scale * (1 + Math.sin(item.pulse) * 0.12);
        if (r < 1.5) return;

        const isShield = item.kind === 'shield';
        const color = isShield ? COLORS.cyan : COLORS.lime;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.shadowBlur = 20;
        ctx.shadowColor = color;

        if (isShield) {
            // Bubble Shield orb
            ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
            ctx.strokeStyle = COLORS.cyan;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#E0FFFF';
            ctx.beginPath();
            ctx.arc(-r * 0.3, -r * 0.3, r * 0.22, 0, Math.PI * 2);
            ctx.fill();
        } else {
            // Nitro Boost bolt badge
            ctx.fillStyle = 'rgba(57, 255, 20, 0.18)';
            ctx.strokeStyle = COLORS.lime;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, 0, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = COLORS.lime;
            ctx.beginPath();
            ctx.moveTo(r * 0.1, -r * 0.65);
            ctx.lineTo(-r * 0.38, r * 0.08);
            ctx.lineTo(r * 0.02, r * 0.08);
            ctx.lineTo(-r * 0.12, r * 0.65);
            ctx.lineTo(r * 0.4, -r * 0.12);
            ctx.lineTo(0, -r * 0.12);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    }

    function drawFrogHoverBike() {
        if (player.invuln > 0 && !player.boosting && Math.floor(player.invuln * 14) % 2 === 0) return;

        const p = project(player.x, player.y, player.z);
        const sh = project(player.x, FLOOR_Y, player.z);
        const s = p.scale;

        // Ground shadow glow directly under hover-bike
        ctx.fillStyle = player.boosting
            ? 'rgba(57, 255, 20, 0.42)'
            : 'rgba(0, 240, 255, 0.28)';
        ctx.beginPath();
        ctx.ellipse(sh.x, sh.y, 52 * s, 11 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(player.tilt);

        // Twin Neon Thruster Plumes (#00F0FF / #39FF14)
        const flameLen = (player.boosting ? 32 : 16) + Math.random() * 14;
        ctx.shadowBlur = player.boosting ? 22 : 12;
        ctx.shadowColor = player.boosting ? COLORS.lime : COLORS.cyan;
        ctx.fillStyle = player.boosting ? COLORS.lime : COLORS.cyan;
        ctx.beginPath();
        ctx.moveTo(-24 * s, 26 * s);
        ctx.lineTo(-16 * s, (26 + flameLen) * s);
        ctx.lineTo(-8 * s, 26 * s);
        ctx.moveTo(8 * s, 26 * s);
        ctx.lineTo(16 * s, (26 + flameLen) * s);
        ctx.lineTo(24 * s, 26 * s);
        ctx.fill();
        ctx.shadowBlur = 0;

        // Stylized Hover-Bike Chassis (#39FF14 Electric Lime + dark core)
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = COLORS.lime;
        ctx.lineWidth = Math.max(2, 2.6 * s);
        ctx.beginPath();
        ctx.moveTo(0, -4 * s);
        ctx.lineTo(44 * s, 18 * s);
        ctx.lineTo(32 * s, 30 * s);
        ctx.lineTo(0, 24 * s);
        ctx.lineTo(-32 * s, 30 * s);
        ctx.lineTo(-44 * s, 18 * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cyan side thruster pods
        ctx.fillStyle = COLORS.cyan;
        ctx.fillRect(-30 * s, 18 * s, 12 * s, 7 * s);
        ctx.fillRect(18 * s, 18 * s, 12 * s, 7 * s);

        // Frog Rider Sprite (uses character.png if loaded, else crisp vector frog)
        if (characterImg.complete && characterImg.naturalWidth > 0) {
            const targetH = 74 * s;
            const aspect = characterImg.naturalWidth / characterImg.naturalHeight;
            const targetW = targetH * aspect;
            ctx.drawImage(characterImg, -targetW / 2, -targetH + 22 * s, targetW, targetH);
        } else {
            // Stylized Electric-Lime Frog Rider fallback
            ctx.fillStyle = '#15803D';
            ctx.strokeStyle = COLORS.lime;
            ctx.lineWidth = 2 * s;
            // Torso & jacket
            ctx.beginPath();
            ctx.ellipse(0, 2 * s, 16 * s, 18 * s, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Head
            ctx.fillStyle = COLORS.lime;
            ctx.beginPath();
            ctx.ellipse(0, -18 * s, 18 * s, 13 * s, 0, 0, Math.PI * 2);
            ctx.fill();
            // Racing goggles
            ctx.fillStyle = COLORS.void;
            ctx.strokeStyle = COLORS.cyan;
            ctx.lineWidth = 2 * s;
            ctx.beginPath();
            ctx.arc(-8 * s, -22 * s, 6 * s, 0, Math.PI * 2);
            ctx.arc(8 * s, -22 * s, 6 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Goggle glints
            ctx.fillStyle = COLORS.cyan;
            ctx.beginPath();
            ctx.arc(-9.5 * s, -23.5 * s, 2 * s, 0, Math.PI * 2);
            ctx.arc(6.5 * s, -23.5 * s, 2 * s, 0, Math.PI * 2);
            ctx.fill();
        }

        // Nitro Surge Aura
        if (player.boosting) {
            ctx.strokeStyle = 'rgba(57, 255, 20, 0.72)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, -4 * s, 58 * s, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Bubble Shield Dome
        if (player.shield) {
            ctx.strokeStyle = 'rgba(0, 240, 255, 0.9)';
            ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
            ctx.shadowBlur = 16;
            ctx.shadowColor = COLORS.cyan;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(0, -6 * s, 62 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        ctx.restore();
    }

    function drawSpeedLines() {
        if (!player.boosting && speed < 820) return;
        const alpha = player.boosting ? 0.42 : Math.min(0.24, (speed - 820) / 700);
        const maxR = Math.hypot(W, H) * 0.55;
        ctx.save();
        ctx.strokeStyle = player.boosting
            ? `rgba(57, 255, 20, ${alpha})`
            : `rgba(0, 240, 255, ${alpha})`;
        ctx.lineWidth = player.boosting ? 2.2 : 1.4;
        for (const l of speedLines) {
            const prog = (l.dist + gameClock * l.speed * (player.boosting ? 1.8 : 0.9)) % 1;
            const r1 = 120 + prog * maxR;
            const r2 = r1 + l.len * (player.boosting ? 1.4 : 0.8);
            ctx.beginPath();
            ctx.moveTo(VP_X + Math.cos(l.angle) * r1, VP_Y + Math.sin(l.angle) * r1);
            ctx.lineTo(VP_X + Math.cos(l.angle) * r2, VP_Y + Math.sin(l.angle) * r2);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawParticles() {
        for (const pt of particles) {
            const p = project(pt.x, pt.y, pt.z);
            const alpha = Math.max(0, pt.life / pt.maxLife);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(1.5, pt.size * p.scale), 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawPopups() {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const pop of popups) {
            const alpha = Math.max(0, pop.life / pop.maxLife);
            ctx.globalAlpha = alpha;
            ctx.font = `900 ${Math.round(18 * pop.scale)}px "Segoe UI", system-ui, sans-serif`;
            ctx.shadowBlur = 12;
            ctx.shadowColor = pop.color;
            ctx.fillStyle = pop.color;
            ctx.fillText(pop.text, pop.x, pop.y);
        }
        ctx.restore();
    }

    function render() {
        ctx.save();
        if (shakeTime > 0) {
            const mag = shakeStrength * (shakeTime / 0.35);
            ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
        }

        drawBackgroundAndGrid();

        // Depth-sorted entities (back to front)
        const renderList = [
            ...obstacles.map(o => ({ type: 'obstacle', obj: o, z: o.z })),
            ...flies.map(f => ({ type: 'fly', obj: f, z: f.z })),
            ...powerups.map(p => ({ type: 'powerup', obj: p, z: p.z })),
            { type: 'player', z: player.z }
        ].sort((a, b) => b.z - a.z);

        for (const item of renderList) {
            if (item.type === 'obstacle') drawObstacle(item.obj);
            else if (item.type === 'fly') drawGoldenFly(item.obj);
            else if (item.type === 'powerup') drawPowerup(item.obj);
            else if (item.type === 'player' && state !== 'menu') drawFrogHoverBike();
        }

        drawParticles();
        drawSpeedLines();
        drawPopups();

        // Subtle screen-edge flash for near-misses, shield pops, collisions
        if (screenFlash > 0) {
            ctx.fillStyle = screenFlashColor;
            ctx.globalAlpha = screenFlash * 0.35;
            ctx.fillRect(0, 0, W, H);
            ctx.globalAlpha = 1;
        }

        ctx.restore();
    }

    // =========================================================================
    // MAIN LOOP
    // =========================================================================
    function loop(now) {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        if (state === 'playing') {
            update(dt);
        } else {
            // Smooth idle synth-swamp motion behind menus
            gameClock += dt;
            gridOffset = (gridOffset + 220 * dt) % 120;
            for (const s of stars) {
                s.z -= 210 * dt;
                if (s.z <= 1) s.z = MAX_Z;
            }
        }

        render();
        requestAnimationFrame(loop);
    }

    // =========================================================================
    // KEYBOARD CONTROLS (WASD + Arrows + Space Nitro + P/Esc Pause + M Mute)
    // =========================================================================
    window.addEventListener('keydown', (e) => {
        const code = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
            e.preventDefault();
        }
        keys[code] = true;

        if (code === 'KeyP' || code === 'Escape') {
            if (state === 'playing' || state === 'paused') {
                e.preventDefault();
                togglePause();
            }
        }
        if (code === 'KeyM') {
            toggleAudio();
        }
    });

    window.addEventListener('keyup', (e) => {
        keys[e.code] = false;
    });

    window.addEventListener('blur', () => {
        Object.keys(keys).forEach(k => { keys[k] = false; });
        touchSteer.left = false;
        touchSteer.right = false;
        touchSteer.boost = false;
    });

    // =========================================================================
    // MOBILE TOUCH / SWIPE DRAG STEERING + ON-SCREEN CONTROLS
    // =========================================================================
    canvas.addEventListener('touchstart', (e) => {
        wrapper.classList.add('is-touch');
        if (state !== 'playing') return;
        ensureAudioContext();
        const t = e.changedTouches[0];
        if (!t) return;
        activeDragId = t.identifier;
        lastDragX = t.clientX;
        lastDragY = t.clientY;
        e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchmove', (e) => {
        if (state !== 'playing' || activeDragId === null) return;
        for (const t of e.changedTouches) {
            if (t.identifier === activeDragId) {
                const dx = t.clientX - lastDragX;
                const dy = t.clientY - lastDragY;
                lastDragX = t.clientX;
                lastDragY = t.clientY;
                const sensitivity = 1.9 * (820 / Math.max(320, W));
                player.x = Math.max(-TRACK_HALF_W + 40, Math.min(TRACK_HALF_W - 40, player.x + dx * sensitivity));
                player.y = Math.max(-135, Math.min(210, player.y + dy * sensitivity * 0.85));
                player.vx = dx * 28;
                player.vy = dy * 20;
                e.preventDefault();
                break;
            }
        }
    }, { passive: false });

    function endDrag(e) {
        if (activeDragId === null) return;
        for (const t of e.changedTouches) {
            if (t.identifier === activeDragId) {
                activeDragId = null;
                break;
            }
        }
    }
    canvas.addEventListener('touchend', endDrag, { passive: true });
    canvas.addEventListener('touchcancel', endDrag, { passive: true });

    function bindHoldButton(btn, prop) {
        if (!btn) return;
        const press = (e) => {
            e.preventDefault();
            e.stopPropagation();
            ensureAudioContext();
            touchSteer[prop] = true;
            btn.classList.add('pressed');
        };
        const release = (e) => {
            e.preventDefault();
            e.stopPropagation();
            touchSteer[prop] = false;
            btn.classList.remove('pressed');
        };
        btn.addEventListener('touchstart', press, { passive: false });
        btn.addEventListener('touchend', release, { passive: false });
        btn.addEventListener('touchcancel', release, { passive: false });
        btn.addEventListener('mousedown', press);
        btn.addEventListener('mouseup', release);
        btn.addEventListener('mouseleave', release);
    }

    bindHoldButton(touchLeftBtn, 'left');
    bindHoldButton(touchRightBtn, 'right');
    bindHoldButton(touchBoostBtn, 'boost');

    // Prevent double-tap zoom quirks on stage
    let lastTapTime = 0;
    document.addEventListener('touchend', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
        const now = Date.now();
        if (now - lastTapTime <= 300) {
            e.preventDefault();
        }
        lastTapTime = now;
    }, { passive: false });

    // =========================================================================
    // UI BUTTON EVENTS
    // =========================================================================
    document.querySelectorAll('.diff-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.diff-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            selectedDifficulty = btn.dataset.diff;
        });
    });

    document.getElementById('startBtn').addEventListener('click', startGame);
    document.getElementById('restartBtn').addEventListener('click', startGame);
    document.getElementById('pauseRestartBtn').addEventListener('click', startGame);
    document.getElementById('resumeBtn').addEventListener('click', togglePause);
    document.getElementById('quitBtn').addEventListener('click', goHome);
    document.getElementById('overHomeBtn').addEventListener('click', goHome);
    document.getElementById('openBoardBtn').addEventListener('click', () => loadLeaderboard('start'));
    document.getElementById('overBoardBtn').addEventListener('click', () => loadLeaderboard('over'));
    document.getElementById('closeBoardBtn').addEventListener('click', () => showScreen(previousScreen));

    if (hud.muteBtn) hud.muteBtn.addEventListener('click', toggleAudio);
    if (hud.pauseBtn) hud.pauseBtn.addEventListener('click', togglePause);

    // =========================================================================
    // BOOT
    // =========================================================================
    initStars();
    initSpeedLines();
    updateHUD();
    lastTime = performance.now();
    requestAnimationFrame(loop);
})();
