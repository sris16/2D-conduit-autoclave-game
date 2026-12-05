
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const levelText = document.getElementById("level");
const scoreText = document.getElementById("score");
const timerText = document.getElementById("timer");
const objectivesText = document.getElementById("objectives");
const message = document.getElementById("gameMessage");
const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const soundBtn = document.getElementById("soundBtn");

let currentLevel = 1;
let score = 0;
let timeLeft = 60;
let collected = 0;

let gameRunning = false;
let gameOver = false;
let levelChanging = false;

let animationId;
let timerInterval;
let audioContext;
let masterGain;
let ambientNodes = [];
let soundEnabled = true;
let ambientStarted = false;
let nextFootstepAt = 0;
let nextWallBumpAt = 0;
let hazardGraceUntil = 0;
let lastHazardHitAt = 0;

const player = {
    x: 50,
    y: 200,
    width: 30,
    height: 35,
    speed: 4
};

let keys = {};

let obstacles = [];
let hazards = [];
let autoclaves = [];
let valves = [];
let hoveredValveId = null;
let lastFrameTime = 0;

const VALVE_INTERACT_RANGE = 62;

const VALVE_STATES = [
    { name: "VENT", rate: -14, color: "#60a5fa", glow: "#3b82f6" },
    { name: "LOW", rate: 6, color: "#2dd4bf", glow: "#14b8a6" },
    { name: "HIGH", rate: 18, color: "#fb923c", glow: "#f97316" }
];

let exit = {
    x: 735,
    y: 185,
    width: 40,
    height: 80
};

function updateSoundButton() {
    soundBtn.textContent = soundEnabled ? "SOUND: ON" : "SOUND: OFF";
    soundBtn.setAttribute("aria-pressed", String(soundEnabled));
}

function ensureAudio() {
    if (!soundEnabled) return false;
    if (!audioContext) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) {
            soundEnabled = false;
            updateSoundButton();
            message.textContent = "Audio is not supported by this browser.";
            return false;
        }

        audioContext = new AudioContextClass();
        masterGain = audioContext.createGain();
        masterGain.gain.value = 0.7;
        masterGain.connect(audioContext.destination);
    }

    if (audioContext.state === "suspended") {
        audioContext.resume().catch(function (error) {
            console.warn("Game audio could not be resumed:", error);
        });
    }
    return true;
}

function playTone(frequency, duration, type, volume, endFrequency) {
    if (!ensureAudio()) return;

    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type || "sine";
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(masterGain);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
}

function playNoise(duration, volume, cutoff) {
    if (!ensureAudio()) return;

    const sampleCount = Math.ceil(audioContext.sampleRate * duration);
    const buffer = audioContext.createBuffer(1, sampleCount, audioContext.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
        samples[i] = Math.random() * 2 - 1;
    }

    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.value = cutoff || 900;
    gain.gain.setValueAtTime(volume || 0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start(now);
}

function playSound(name) {
    if (!soundEnabled) return;
    if (name === "valve") {
        playTone(320, 0.09, "triangle", 0.08, 520);
        playNoise(0.06, 0.03, 1200);
    } else if (name === "sterilize") {
        playTone(587, 0.14, "sine", 0.09, 880);
        setTimeout(function () { playTone(880, 0.22, "sine", 0.08, 1318); }, 90);
    } else if (name === "step") {
        playNoise(0.045, 0.018, 500);
    } else if (name === "bump") {
        playTone(115, 0.12, "triangle", 0.08, 65);
        playNoise(0.09, 0.035, 380);
    } else if (name === "hazard") {
        playTone(190, 0.32, "sawtooth", 0.12, 72);
        playNoise(0.2, 0.06, 700);
    } else if (name === "level") {
        playTone(440, 0.18, "sine", 0.07, 660);
        setTimeout(function () { playTone(660, 0.25, "sine", 0.07, 880); }, 150);
    } else if (name === "win") {
        playTone(523, 0.32, "sine", 0.08, 784);
        setTimeout(function () { playTone(659, 0.36, "sine", 0.08, 988); }, 180);
        setTimeout(function () { playTone(784, 0.55, "sine", 0.08, 1175); }, 360);
    } else if (name === "lose") {
        playTone(250, 0.55, "triangle", 0.1, 90);
    }
}

function startAmbient() {
    if (!ensureAudio()) return;
    if (!ambientStarted) {
        const hum = audioContext.createOscillator();
        const humGain = audioContext.createGain();
        const hiss = audioContext.createBufferSource();
        const hissFilter = audioContext.createBiquadFilter();
        const hissGain = audioContext.createGain();
        const noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
        const noiseSamples = noiseBuffer.getChannelData(0);

        for (let i = 0; i < noiseSamples.length; i++) {
            noiseSamples[i] = Math.random() * 2 - 1;
        }

        hum.type = "triangle";
        hum.frequency.value = 54;
        humGain.gain.value = 0;
        hiss.buffer = noiseBuffer;
        hiss.loop = true;
        hissFilter.type = "lowpass";
        hissFilter.frequency.value = 420;
        hissGain.gain.value = 0;
        hum.connect(humGain);
        humGain.connect(masterGain);
        hiss.connect(hissFilter);
        hissFilter.connect(hissGain);
        hissGain.connect(masterGain);
        hum.start();
        hiss.start();
        ambientNodes = [{ source: hum, gain: humGain }, { source: hiss, gain: hissGain }];
        ambientStarted = true;
    }

    ambientNodes.forEach(function (node, index) {
        node.gain.gain.cancelScheduledValues(audioContext.currentTime);
        node.gain.gain.setTargetAtTime(index === 0 ? 0.035 : 0.012, audioContext.currentTime, 0.35);
    });
}

function stopAmbient() {
    if (!audioContext || !ambientStarted) return;
    ambientNodes.forEach(function (node) {
        node.gain.gain.cancelScheduledValues(audioContext.currentTime);
        node.gain.gain.setTargetAtTime(0, audioContext.currentTime, 0.2);
    });
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    updateSoundButton();
    if (soundEnabled) {
        ensureAudio();
        if (gameRunning) startAmbient();
    } else {
        stopAmbient();
        if (masterGain && audioContext) {
            masterGain.gain.setTargetAtTime(0, audioContext.currentTime, 0.04);
        }
    }
    if (soundEnabled && masterGain && audioContext) {
        masterGain.gain.setTargetAtTime(0.7, audioContext.currentTime, 0.04);
    }
}

// Keyboard and mouse controls
document.addEventListener("keydown", function (e) {
    const key = e.key.toLowerCase();
    keys[key] = true;

    if ((key === "e" || key === " ") && !e.repeat && gameRunning && !gameOver && !levelChanging) {
        if (key === " ") e.preventDefault();
        const nearest = getNearestValve();
        if (nearest) {
            cycleValve(nearest);
        }
    }

    if (key === "r" && !e.repeat) {
        restartGame();
    }
});

document.addEventListener("keyup", function (e) {
    keys[e.key.toLowerCase()] = false;
});

window.addEventListener("blur", function () {
    keys = {};
});

function getCanvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return {
        x: (e.clientX - rect.left) * (canvas.width / rect.width),
        y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
}

function findValveAtPoint(px, py) {
    for (let valve of valves) {
        const dx = px - valve.x;
        const dy = py - valve.y;
        if (Math.hypot(dx, dy) <= valve.radius + 10) {
            return valve;
        }
    }
    return null;
}

canvas.addEventListener("mousemove", function (e) {
    if (!gameRunning || gameOver) {
        hoveredValveId = null;
        canvas.style.cursor = "default";
        return;
    }
    const pt = getCanvasPoint(e);
    const valve = findValveAtPoint(pt.x, pt.y);
    hoveredValveId = valve ? valve.id : null;
    canvas.style.cursor = valve ? "pointer" : "default";
});

canvas.addEventListener("click", function (e) {
    if (!gameRunning || gameOver || levelChanging) return;
    const pt = getCanvasPoint(e);
    const valve = findValveAtPoint(pt.x, pt.y);
    if (valve) {
        if (isPlayerNearValve(valve)) {
            cycleValve(valve);
        } else {
            const autoclave = autoclaves[valve.autoclaveId];
            const label = autoclave ? autoclave.label : "that";
            message.textContent = "Move closer to the " + label + " valve to cycle it!";
            playSound("bump");
        }
    }
});

// Level 1: Controlled tutorial room
function setupLevel1() {
    currentLevel = 1;
    player.x = 50;
    player.y = 200;

    collected = 0;
    timeLeft = 75;
    hazardGraceUntil = 0;
    hoveredValveId = null;

    obstacles = [
        { x: 130, y: 170, width: 100, height: 20 },
        { x: 320, y: 80, width: 20, height: 150 },
        { x: 480, y: 235, width: 120, height: 20 }
    ];

    autoclaves = [
        { id: 0, label: "A-1", x: 215, y: 48, width: 64, height: 54, pressure: 22, safeMin: 45, safeMax: 75, sterilization: 0, sterilized: false },
        { id: 1, label: "A-2", x: 385, y: 318, width: 64, height: 54, pressure: 25, safeMin: 45, safeMax: 75, sterilization: 0, sterilized: false },
        { id: 2, label: "A-3", x: 585, y: 58, width: 64, height: 54, pressure: 18, safeMin: 50, safeMax: 78, sterilization: 0, sterilized: false }
    ];

    valves = [
        { id: 0, x: 135, y: 92, radius: 16, autoclaveId: 0, state: 0 },
        { id: 1, x: 295, y: 345, radius: 16, autoclaveId: 1, state: 0 },
        { id: 2, x: 485, y: 112, radius: 16, autoclaveId: 2, state: 0 }
    ];

    hazards = [];

    updateHUD();
}

// Level 2: High-pressure finale
function setupLevel2() {
    currentLevel = 2;
    player.x = 50;
    player.y = 200;

    collected = 0;
    timeLeft = 80;
    hazardGraceUntil = 0;
    hoveredValveId = null;

    obstacles = [
        { x: 170, y: 120, width: 20, height: 190 },
        { x: 350, y: 40, width: 20, height: 160 },
        { x: 350, y: 260, width: 20, height: 150 },
        { x: 530, y: 130, width: 110, height: 20 },
        { x: 530, y: 290, width: 110, height: 20 }
    ];

    autoclaves = [
        { id: 0, label: "A-1", x: 235, y: 48, width: 64, height: 54, pressure: 20, safeMin: 50, safeMax: 74, sterilization: 0, sterilized: false },
        { id: 1, label: "A-2", x: 235, y: 340, width: 64, height: 54, pressure: 28, safeMin: 50, safeMax: 74, sterilization: 0, sterilized: false },
        { id: 2, label: "A-3", x: 555, y: 48, width: 64, height: 54, pressure: 15, safeMin: 52, safeMax: 75, sterilization: 0, sterilized: false }
    ];

    valves = [
        { id: 0, x: 225, y: 145, radius: 16, autoclaveId: 0, state: 0 },
        { id: 1, x: 225, y: 295, radius: 16, autoclaveId: 1, state: 0 },
        { id: 2, x: 465, y: 215, radius: 16, autoclaveId: 2, state: 0 }
    ];

    hazards = [
        { x: 280, y: 200, width: 28, height: 28, dx: 0, dy: 2.0, minY: 115, maxY: 315 },
        { x: 420, y: 105, width: 28, height: 28, dx: 2.3, dy: 0, minX: 390, maxX: 520 },
        { x: 460, y: 345, width: 28, height: 28, dx: 2.4, dy: 0, minX: 390, maxX: 660 }
    ];

    updateHUD();
}

// Update score and level information
function updateHUD() {
    levelText.textContent = currentLevel;
    scoreText.textContent = score;
    timerText.textContent = timeLeft;
    objectivesText.textContent = collected + "/3";
}

// Collision detection
function isColliding(a, b) {
    return (
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y
    );
}

function collidesWithSolid(rect) {
    for (let wall of obstacles) {
        if (isColliding(rect, wall)) return true;
    }
    for (let autoclave of autoclaves) {
        if (isColliding(rect, autoclave)) return true;
    }
    return false;
}

// Player movement
function movePlayer(dt) {
    let oldX = player.x;
    let oldY = player.y;
    const step = player.speed * 60 * dt;
    let moveX = 0;
    let moveY = 0;

    if (keys["arrowup"] || keys["w"]) moveY -= step;
    if (keys["arrowdown"] || keys["s"]) moveY += step;
    if (keys["arrowleft"] || keys["a"]) moveX -= step;
    if (keys["arrowright"] || keys["d"]) moveX += step;

    let bumped = false;

    if (moveX !== 0) {
        player.x = Math.max(12, Math.min(canvas.width - 12 - player.width, player.x + moveX));
        if (collidesWithSolid(player)) {
            player.x = oldX;
            bumped = true;
        }
    }

    if (moveY !== 0) {
        player.y = Math.max(12, Math.min(canvas.height - 12 - player.height, player.y + moveY));
        if (collidesWithSolid(player)) {
            player.y = oldY;
            bumped = true;
        }
    }

    if (bumped && performance.now() > nextWallBumpAt) {
        playSound("bump");
        nextWallBumpAt = performance.now() + 450;
    }

    if ((player.x !== oldX || player.y !== oldY) && performance.now() > nextFootstepAt) {
        playSound("step");
        nextFootstepAt = performance.now() + 260;
    }
}

// Move arcing voltage surges in Level 2
function moveHazards(dt) {
    for (let hazard of hazards) {
        hazard.x += (hazard.dx || 0) * 60 * dt;
        hazard.y += (hazard.dy || 0) * 60 * dt;

        const minX = hazard.minX !== undefined ? hazard.minX : 240;
        const maxX = hazard.maxX !== undefined ? hazard.maxX : 670;
        const minY = hazard.minY !== undefined ? hazard.minY : 110;
        const maxY = hazard.maxY !== undefined ? hazard.maxY : 360;

        if (hazard.dx && (hazard.x < minX || hazard.x > maxX)) {
            hazard.x = Math.max(minX, Math.min(maxX, hazard.x));
            hazard.dx *= -1;
        }
        if (hazard.dy && (hazard.y < minY || hazard.y > maxY)) {
            hazard.y = Math.max(minY, Math.min(maxY, hazard.y));
            hazard.dy *= -1;
        }

        if (performance.now() > hazardGraceUntil && isColliding(player, hazard)) {
            player.x = 50;
            player.y = 200;

            timeLeft = Math.max(0, timeLeft - 3);
            hazardGraceUntil = performance.now() + 1000;
            lastHazardHitAt = hazardGraceUntil;

            // Voltage surge spikes unsterilized autoclaves slightly
            for (let a of autoclaves) {
                if (!a.sterilized) {
                    a.pressure = Math.min(98, a.pressure + 8);
                }
            }

            playSound("hazard");
            message.textContent = "VOLTAGE SURGE HIT! -3s & conduit pressure spiked!";
            updateHUD();

            if (timeLeft <= 0) {
                loseGame();
                return;
            }
        }
    }
}

// Valve & Autoclave cycle logic
function isPlayerNearValve(valve) {
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;
    return Math.hypot(px - valve.x, py - valve.y) <= VALVE_INTERACT_RANGE;
}

function getNearestValve() {
    const px = player.x + player.width / 2;
    const py = player.y + player.height / 2;
    let best = null;
    let bestDist = VALVE_INTERACT_RANGE;

    for (let valve of valves) {
        const d = Math.hypot(px - valve.x, py - valve.y);
        if (d <= bestDist) {
            best = valve;
            bestDist = d;
        }
    }
    return best;
}

function cycleValve(valve) {
    valve.state = (valve.state + 1) % VALVE_STATES.length;
    const stateInfo = VALVE_STATES[valve.state];
    const autoclave = autoclaves[valve.autoclaveId];
    playSound("valve");
    if (autoclave && !autoclave.sterilized) {
        message.textContent = autoclave.label + " steam valve set to " + stateInfo.name + " (Safe band: " + autoclave.safeMin + "-" + autoclave.safeMax + " PSI).";
    }
}

function updateAutoclaves(dt) {
    for (let valve of valves) {
        const autoclave = autoclaves[valve.autoclaveId];
        if (!autoclave || autoclave.sterilized) continue;

        const rate = VALVE_STATES[valve.state].rate;
        autoclave.pressure = Math.max(0, Math.min(100, autoclave.pressure + rate * dt));

        if (autoclave.pressure >= 100) {
            // Emergency blowoff on overpressure
            autoclave.pressure = 30;
            autoclave.sterilization = Math.max(0, autoclave.sterilization - 35);
            valve.state = 0;
            playSound("hazard");
            message.textContent = autoclave.label + " OVERPRESSURE BLOWOFF! Cycle valve to regulate PSI.";
            continue;
        }

        if (autoclave.pressure >= autoclave.safeMin && autoclave.pressure <= autoclave.safeMax) {
            autoclave.sterilization = Math.min(100, autoclave.sterilization + 25 * dt);
            if (autoclave.sterilization >= 100) {
                autoclave.sterilized = true;
                valve.state = 0;
                collected++;
                score += 25;
                playSound("sterilize");
                updateHUD();
                if (collected === autoclaves.length) {
                    message.textContent = "All sealed trays sterilized! Proceed to the AIRLOCK!";
                } else {
                    message.textContent = autoclave.label + " sealed tray STERILIZED! (" + collected + "/" + autoclaves.length + ")";
                }
            }
        }
    }
}

// Check exit
function checkExit() {
    if (!isColliding(player, exit)) return;

    if (collected < autoclaves.length) {
        if (performance.now() - lastHazardHitAt > 800) {
            message.textContent = "Sterilize all " + autoclaves.length + " sealed trays before exiting!";
        }
        return;
    }

    if (currentLevel === 1 && !levelChanging) {
        levelChanging = true;
        gameRunning = false;

        message.textContent = "LEVEL 1 COMPLETED! Loading Level 2...";
        playSound("level");
        stopAmbient();

        cancelAnimationFrame(animationId);
        clearInterval(timerInterval);

        setTimeout(function () {
            setupLevel2();
            message.textContent = "LEVEL 2: Sterilize all 3 sealed trays and reach the airlock!";
            levelChanging = false;
            startAmbient();
            startGameLoop();
        }, 1500);
    }

    else if (currentLevel === 2) {
        winGame();
    }
}

// Industrial background
function drawBackground() {
    const floor = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    floor.addColorStop(0, "#25313a");
    floor.addColorStop(0.55, "#1c2831");
    floor.addColorStop(1, "#27343a");
    ctx.fillStyle = floor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Floor grid
    ctx.strokeStyle = "rgba(142, 165, 172, 0.12)";
    ctx.lineWidth = 1;

    for (let x = 0; x < canvas.width; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }

    for (let y = 0; y < canvas.height; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }

    // Broad steel floor panels, rivets, and fixed perimeter rails.
    ctx.strokeStyle = "rgba(8, 14, 18, 0.45)";
    ctx.lineWidth = 2;
    for (let x = 160; x < canvas.width; x += 160) {
        ctx.beginPath();
        ctx.moveTo(x, 12);
        ctx.lineTo(x, canvas.height - 12);
        ctx.stroke();
        for (let y = 28; y < canvas.height - 20; y += 80) {
            ctx.fillStyle = "rgba(186, 202, 202, 0.4)";
            ctx.beginPath();
            ctx.arc(x + 7, y, 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    const rail = ctx.createLinearGradient(0, 0, 0, 12);
    rail.addColorStop(0, "#68777b");
    rail.addColorStop(0.35, "#344247");
    rail.addColorStop(1, "#121a1d");
    ctx.fillStyle = rail;
    ctx.fillRect(0, 0, 800, 12);
    ctx.fillRect(0, 438, 800, 12);
    ctx.fillRect(0, 0, 12, 450);
    ctx.fillRect(788, 0, 12, 450);

    // Pressure-lock exit with locked/unlocked status lamp.
    const exitUnlocked = autoclaves.length > 0 && collected >= autoclaves.length;
    const pulse = 0.65 + Math.sin(performance.now() / 240) * 0.15;
    ctx.save();
    ctx.shadowColor = exitUnlocked ? "#37f3a5" : "#f59e0b";
    ctx.shadowBlur = exitUnlocked ? (12 + pulse * 12) : 6;
    const door = ctx.createLinearGradient(exit.x, exit.y, exit.x + exit.width, exit.y);
    door.addColorStop(0, exitUnlocked ? "#123a32" : "#2c2419");
    door.addColorStop(0.5, exitUnlocked ? "#198c68" : "#5c4524");
    door.addColorStop(1, exitUnlocked ? "#102e2a" : "#241d15");
    ctx.fillStyle = door;
    ctx.fillRect(exit.x, exit.y, exit.width, exit.height);
    ctx.restore();
    ctx.strokeStyle = exitUnlocked ? "#66ffc3" : "#fbbf24";
    ctx.lineWidth = 2;
    ctx.strokeRect(exit.x + 3, exit.y + 3, exit.width - 6, exit.height - 6);
    ctx.fillStyle = exitUnlocked ? "#d9fff0" : "#fde68a";
    ctx.fillRect(exit.x + 8, exit.y + 17, 24, 2);
    ctx.fillRect(exit.x + 8, exit.y + 24, 24, 2);
    ctx.fillStyle = exitUnlocked ? ("rgba(87, 255, 187, " + pulse + ")") : "rgba(251, 191, 36, 0.85)";
    ctx.beginPath();
    ctx.arc(exit.x + exit.width / 2, exit.y + 10, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = exitUnlocked ? "#c8ffe8" : "#fef3c7";
    ctx.font = "bold 10px Arial";
    ctx.textAlign = "center";
    ctx.fillText(exitUnlocked ? "AIRLOCK" : "LOCKED", exit.x + exit.width / 2, exit.y + 60);
    ctx.textAlign = "left";
}

// Draw walls
function drawObstacles() {
    for (let wall of obstacles) {
        const metal = ctx.createLinearGradient(wall.x, wall.y, wall.x, wall.y + wall.height);
        metal.addColorStop(0, "#a2afb0");
        metal.addColorStop(0.18, "#65777a");
        metal.addColorStop(0.5, "#435356");
        metal.addColorStop(1, "#263337");
        ctx.fillStyle = metal;
        ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
        ctx.fillStyle = "rgba(225, 238, 231, 0.32)";
        ctx.fillRect(wall.x + 3, wall.y + 3, Math.max(0, wall.width - 6), 2);
        ctx.strokeStyle = "#b4c2bd";
        ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
        const boltPositions = wall.width > wall.height
            ? [[wall.x + 6, wall.y + wall.height / 2], [wall.x + wall.width - 6, wall.y + wall.height / 2]]
            : [[wall.x + wall.width / 2, wall.y + 6], [wall.x + wall.width / 2, wall.y + wall.height - 6]];
        boltPositions.forEach(function (bolt) {
            ctx.fillStyle = "#d4dfd9";
            ctx.beginPath();
            ctx.arc(bolt[0], bolt[1], 2, 0, Math.PI * 2);
            ctx.fill();
        });
    }
}

// Draw arcing voltage surges
function drawHazards() {
    const t = performance.now();
    for (let hazard of hazards) {
        const cx = hazard.x + hazard.width / 2;
        const cy = hazard.y + hazard.height / 2;
        const r = hazard.width / 2;

        ctx.save();
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 16;

        // Outer electric aura
        ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2 + Math.sin(t / 90 + hazard.x) * 2, 0, Math.PI * 2);
        ctx.stroke();

        // Plasma core
        const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
        core.addColorStop(0, "#ffffff");
        core.addColorStop(0.45, "#38bdf8");
        core.addColorStop(1, "#1d4ed8");
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
        ctx.fill();

        // Crackling lightning arcs
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 4; i++) {
            const baseAngle = (t / 140) + (i * Math.PI) / 2;
            const midX = cx + Math.cos(baseAngle + 0.25) * (r * 0.7);
            const midY = cy + Math.sin(baseAngle - 0.25) * (r * 0.7);
            const endX = cx + Math.cos(baseAngle) * (r + 7);
            const endY = cy + Math.sin(baseAngle) * (r + 7);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(midX, midY);
            ctx.lineTo(endX, endY);
            ctx.stroke();
        }
        ctx.restore();
    }
}

// Draw plasma-conduit pipes connecting steam valves to autoclaves
function drawConduits() {
    for (let valve of valves) {
        const autoclave = autoclaves[valve.autoclaveId];
        if (!autoclave) continue;

        const targetX = autoclave.x + autoclave.width / 2;
        const targetY = autoclave.y + autoclave.height / 2;
        const stateInfo = VALVE_STATES[valve.state];
        const active = !autoclave.sterilized && valve.state > 0;

        ctx.save();
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        // Outer pipe casing
        ctx.strokeStyle = "#2b3d42";
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.moveTo(valve.x, valve.y);
        ctx.lineTo(targetX, valve.y);
        ctx.lineTo(targetX, targetY);
        ctx.stroke();

        // Inner plasma/steam flow line
        ctx.strokeStyle = autoclave.sterilized ? "#34d399" : (active ? stateInfo.color : "#475569");
        ctx.lineWidth = 4;
        if (active) {
            ctx.shadowColor = stateInfo.glow;
            ctx.shadowBlur = 8;
        }
        ctx.beginPath();
        ctx.moveTo(valve.x, valve.y);
        ctx.lineTo(targetX, valve.y);
        ctx.lineTo(targetX, targetY);
        ctx.stroke();
        ctx.restore();
    }
}

// Draw steam valves
function drawValves() {
    const nearest = gameRunning && !gameOver ? getNearestValve() : null;

    for (let valve of valves) {
        const stateInfo = VALVE_STATES[valve.state];
        const autoclave = autoclaves[valve.autoclaveId];
        const isHighlighted = (nearest && nearest.id === valve.id) || hoveredValveId === valve.id;

        ctx.save();
        if (isHighlighted) {
            ctx.shadowColor = "#99f6e4";
            ctx.shadowBlur = 14;
        } else {
            ctx.shadowColor = stateInfo.glow;
            ctx.shadowBlur = 6;
        }

        // Valve wheel body
        ctx.fillStyle = "#162429";
        ctx.beginPath();
        ctx.arc(valve.x, valve.y, valve.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isHighlighted ? "#e2fff9" : stateInfo.color;
        ctx.lineWidth = isHighlighted ? 3 : 2.5;
        ctx.stroke();

        // Valve spokes rotated by state
        const angle = (valve.state * Math.PI) / 3;
        ctx.strokeStyle = stateInfo.color;
        ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) {
            const a = angle + (i * Math.PI) / 3;
            ctx.beginPath();
            ctx.moveTo(valve.x + Math.cos(a) * (valve.radius - 3), valve.y + Math.sin(a) * (valve.radius - 3));
            ctx.lineTo(valve.x - Math.cos(a) * (valve.radius - 3), valve.y - Math.sin(a) * (valve.radius - 3));
            ctx.stroke();
        }
        ctx.restore();

        // State badge below valve
        ctx.textAlign = "center";
        ctx.font = "bold 10px Arial";
        ctx.fillStyle = stateInfo.color;
        ctx.fillText(stateInfo.name, valve.x, valve.y + valve.radius + 12);

        if (isHighlighted && autoclave && !autoclave.sterilized) {
            const inRange = isPlayerNearValve(valve);
            ctx.fillStyle = inRange ? "#e6fffa" : "#fca5a5";
            ctx.font = "bold 10px Arial";
            ctx.fillText(inRange ? "[E / CLICK]" : "TOO FAR", valve.x, valve.y - valve.radius - 7);
        }
        ctx.textAlign = "left";
    }
}

// Draw plasma-conduit autoclave assemblies & sealed trays
function drawAutoclaves() {
    for (let a of autoclaves) {
        const inBand = a.pressure >= a.safeMin && a.pressure <= a.safeMax;
        const overPressure = a.pressure > a.safeMax;

        ctx.save();
        // Chamber housing
        ctx.shadowColor = a.sterilized ? "#34d399" : (overPressure ? "#ef4444" : (inBand ? "#2dd4bf" : "#0f172a"));
        ctx.shadowBlur = a.sterilized || inBand || overPressure ? 12 : 4;

        const bodyGrad = ctx.createLinearGradient(a.x, a.y, a.x, a.y + a.height);
        bodyGrad.addColorStop(0, "#33474d");
        bodyGrad.addColorStop(1, "#182428");
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(a.x, a.y, a.width, a.height);
        ctx.restore();

        ctx.strokeStyle = a.sterilized ? "#34d399" : (overPressure ? "#f87171" : (inBand ? "#5eead4" : "#64748b"));
        ctx.lineWidth = 2;
        ctx.strokeRect(a.x, a.y, a.width, a.height);

        // Sealed tray window inside chamber
        ctx.fillStyle = a.sterilized ? "rgba(52, 211, 153, 0.25)" : "rgba(15, 23, 42, 0.75)";
        ctx.fillRect(a.x + 8, a.y + 14, a.width - 16, 14);
        ctx.strokeStyle = a.sterilized ? "#6ee7b7" : "#475569";
        ctx.lineWidth = 1;
        ctx.strokeRect(a.x + 8, a.y + 14, a.width - 16, 14);

        // Label
        ctx.textAlign = "center";
        ctx.font = "bold 10px Arial";
        ctx.fillStyle = a.sterilized ? "#6ee7b7" : "#cbd5e1";
        ctx.fillText(a.sterilized ? a.label + " OK" : a.label + " " + Math.round(a.pressure) + " PSI", a.x + a.width / 2, a.y + 11);

        // Pressure bar with safe band marker
        const barX = a.x + 6;
        const barY = a.y + 32;
        const barW = a.width - 12;
        const barH = 7;

        ctx.fillStyle = "#0f172a";
        ctx.fillRect(barX, barY, barW, barH);

        // Safe pressure band highlight
        const safeStart = barX + (a.safeMin / 100) * barW;
        const safeWidth = ((a.safeMax - a.safeMin) / 100) * barW;
        ctx.fillStyle = "rgba(52, 211, 153, 0.35)";
        ctx.fillRect(safeStart, barY, safeWidth, barH);

        // Current pressure fill
        ctx.fillStyle = a.sterilized ? "#34d399" : (overPressure ? "#ef4444" : (inBand ? "#2dd4bf" : "#60a5fa"));
        ctx.fillRect(barX, barY, (a.pressure / 100) * barW, barH);

        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1;
        ctx.strokeRect(barX, barY, barW, barH);

        // Sterilization progress bar
        const progY = a.y + 42;
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(barX, progY, barW, 5);
        ctx.fillStyle = a.sterilized ? "#34d399" : "#fbbf24";
        ctx.fillRect(barX, progY, (a.sterilization / 100) * barW, 5);

        ctx.textAlign = "left";
    }
}

// Draw robot player
function drawPlayer() {
    const body = ctx.createLinearGradient(player.x, player.y + 10, player.x, player.y + 34);
    body.addColorStop(0, "#73eaff");
    body.addColorStop(0.45, "#149bc0");
    body.addColorStop(1, "#07536f");
    ctx.save();
    ctx.shadowColor = "#20cfff";
    ctx.shadowBlur = 9;
    ctx.fillStyle = body;
    ctx.fillRect(player.x + 3, player.y + 10, 24, 22);

    const helmet = ctx.createLinearGradient(player.x, player.y, player.x, player.y + 17);
    helmet.addColorStop(0, "#f5fff9");
    helmet.addColorStop(0.5, "#aabfc1");
    helmet.addColorStop(1, "#60777c");
    ctx.fillStyle = helmet;
    ctx.fillRect(player.x + 2, player.y, 26, 17);
    ctx.restore();
    ctx.strokeStyle = "#d2e6df";
    ctx.strokeRect(player.x + 2, player.y, 26, 17);
    ctx.fillStyle = "#152238";
    ctx.fillRect(player.x + 7, player.y + 5, 5, 5);
    ctx.fillRect(player.x + 19, player.y + 5, 5, 5);
    ctx.fillStyle = "#6efaff";
    ctx.fillRect(player.x + 8, player.y + 6, 2, 2);
    ctx.fillRect(player.x + 20, player.y + 6, 2, 2);
    ctx.fillStyle = "#d3d9d3";
    ctx.fillRect(player.x + 5, player.y + 32, 7, 3);
    ctx.fillRect(player.x + 18, player.y + 32, 7, 3);

    // Antenna
    ctx.strokeStyle = "#00e5ff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(player.x + 15, player.y);
    ctx.lineTo(player.x + 15, player.y - 8);
    ctx.stroke();

    ctx.fillStyle = "#ff4081";
    ctx.beginPath();
    ctx.arc(player.x + 15, player.y - 9, 3, 0, Math.PI * 2);
    ctx.fill();
}

// Draw far-side target indicators (showing autoclave status on far right wall)
function drawFarSideIndicators() {
    const panelX = 720;
    const panelY = 24;
    const panelW = 62;
    const panelH = 148;

    ctx.save();
    ctx.fillStyle = "rgba(13, 24, 28, 0.88)";
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.strokeStyle = "#45656a";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(panelX, panelY, panelW, panelH);

    ctx.textAlign = "center";
    ctx.fillStyle = "#88e5dd";
    ctx.font = "bold 9px Arial";
    ctx.fillText("TARGETS", panelX + panelW / 2, panelY + 14);

    autoclaves.forEach(function (a, idx) {
        const rowY = panelY + 28 + idx * 40;
        const inBand = a.pressure >= a.safeMin && a.pressure <= a.safeMax;
        const statusColor = a.sterilized ? "#34d399" : (a.pressure > a.safeMax ? "#f87171" : (inBand ? "#2dd4bf" : "#64748b"));

        ctx.fillStyle = statusColor;
        ctx.beginPath();
        ctx.arc(panelX + 14, rowY + 6, 5, 0, Math.PI * 2);
        ctx.fill();

        ctx.textAlign = "left";
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "bold 10px Arial";
        ctx.fillText(a.label, panelX + 24, rowY + 9);

        ctx.fillStyle = a.sterilized ? "#6ee7b7" : "#94a3b8";
        ctx.font = "9px Arial";
        ctx.fillText(a.sterilized ? "DONE" : Math.round(a.pressure) + " PSI", panelX + 10, rowY + 23);
    });
    ctx.restore();
}

// Level 1 controlled tutorial overlay hint
function drawTutorialHint() {
    if (currentLevel !== 1 || collected >= autoclaves.length) return;
    ctx.save();
    ctx.fillStyle = "rgba(15, 29, 34, 0.82)";
    ctx.fillRect(18, 18, 250, 26);
    ctx.strokeStyle = "#2dd4bf";
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 18, 250, 26);
    ctx.fillStyle = "#ccfbf1";
    ctx.font = "bold 11px Arial";
    ctx.fillText("TUTORIAL: Cycle valves [E/Click] -> green band", 26, 35);
    ctx.restore();
}

// Drifting fog rolling in from the far side in Level 2
function drawFog() {
    if (currentLevel !== 2) return;

    const totalTime = 80;
    const fogProgress = Math.max(0.08, Math.min(1, (totalTime - timeLeft) / totalTime));
    const fogStartX = canvas.width - (140 + fogProgress * 460);
    const drift = Math.sin(performance.now() / 1100) * 14;

    ctx.save();
    const fogGrad = ctx.createLinearGradient(fogStartX, 0, canvas.width, 0);
    fogGrad.addColorStop(0, "rgba(18, 30, 36, 0)");
    fogGrad.addColorStop(0.35, "rgba(130, 165, 175, " + (0.28 + fogProgress * 0.35).toFixed(2) + ")");
    fogGrad.addColorStop(1, "rgba(155, 190, 200, " + (0.45 + fogProgress * 0.5).toFixed(2) + ")");

    ctx.fillStyle = fogGrad;
    ctx.fillRect(fogStartX, 0, canvas.width - fogStartX, canvas.height);

    // Animated drifting mist wisps over the far-side indicators
    for (let i = 0; i < 4; i++) {
        const wispY = 45 + i * 105 + Math.cos(performance.now() / 1400 + i) * 12;
        const wispX = canvas.width - 110 - fogProgress * 120 + drift * (i % 2 === 0 ? 1 : -1);
        const wisp = ctx.createRadialGradient(wispX, wispY, 10, wispX, wispY, 110);
        wisp.addColorStop(0, "rgba(185, 215, 222, " + (0.25 + fogProgress * 0.45).toFixed(2) + ")");
        wisp.addColorStop(1, "rgba(185, 215, 222, 0)");
        ctx.fillStyle = wisp;
        ctx.fillRect(wispX - 110, wispY - 110, 220, 220);
    }
    ctx.restore();
}

// Draw the game
function drawGame() {
    drawBackground();
    drawConduits();
    drawObstacles();
    drawAutoclaves();
    drawValves();
    drawHazards();
    drawFarSideIndicators();
    drawFog();
    drawPlayer();
    drawTutorialHint();
}

// Timer
function updateTimer() {
    if (!gameRunning || gameOver || levelChanging) return;

    timeLeft--;
    updateHUD();

    if (timeLeft <= 0) {
        loseGame();
    }
}

// Mission completed screen
function winGame() {
    if (gameOver) return;

    gameRunning = false;
    gameOver = true;
    levelChanging = false;

    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    message.textContent = "CONGRATULATIONS! BOTH LEVELS COMPLETED!";
    playSound("win");
    stopAmbient();

    drawGame();

    // Dark victory panel
    ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
    ctx.fillRect(80, 110, 640, 230);

    ctx.strokeStyle = "#42ffb0";
    ctx.lineWidth = 4;
    ctx.strokeRect(80, 110, 640, 230);

    // Heading
    ctx.textAlign = "center";
    ctx.fillStyle = "#42ffb0";
    ctx.font = "bold 36px Arial";

    ctx.fillText("MISSION COMPLETED!", 400, 175);

    // Final score
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 26px Arial";

    ctx.fillText("Final Score: " + score, 400, 225);

    // Congratulations message
    ctx.fillStyle = "#42dcff";
    ctx.font = "20px Arial";

    ctx.fillText("You completed both levels!", 400, 270);

    ctx.fillStyle = "#ffd700";
    ctx.font = "17px Arial";

    ctx.fillText("All sealed trays sterilized. Substation secured!", 400, 310);

    ctx.textAlign = "left";
}

// Game over screen
function loseGame() {
    if (gameOver) return;

    gameRunning = false;
    gameOver = true;

    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    message.textContent = "TIME UP! Press Restart to try again.";
    playSound("lose");
    stopAmbient();

    drawGame();

    ctx.fillStyle = "rgba(0, 0, 0, 0.90)";
    ctx.fillRect(120, 150, 560, 150);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ff5252";
    ctx.font = "bold 36px Arial";

    ctx.fillText("GAME OVER!", 400, 210);

    ctx.fillStyle = "#ffffff";
    ctx.font = "22px Arial";

    ctx.fillText("Your Score: " + score, 400, 255);

    ctx.textAlign = "left";
}

// Main game loop
function gameLoop(timestamp) {
    if (!gameRunning || gameOver) return;

    const now = timestamp || performance.now();
    const dt = lastFrameTime ? Math.min(0.05, (now - lastFrameTime) / 1000) : 1 / 60;
    lastFrameTime = now;

    movePlayer(dt);

    if (currentLevel === 2) {
        moveHazards(dt);
    }

    updateAutoclaves(dt);

    drawGame();

    checkExit();

    if (gameRunning && !gameOver) {
        animationId = requestAnimationFrame(gameLoop);
    }
}

// Start game loop and timer
function startGameLoop() {
    if (gameOver) return;

    gameRunning = true;
    lastFrameTime = 0;

    cancelAnimationFrame(animationId);

    animationId = requestAnimationFrame(gameLoop);

    clearInterval(timerInterval);
    timerInterval = setInterval(updateTimer, 1000);
}

// Start button
function startGame() {
    if (gameRunning || gameOver) return;

    message.textContent = "Cycle steam valves [E / Click] to sterilize all 3 sealed trays!";
    ensureAudio();
    startAmbient();

    startGameLoop();
}

// Restart game immediately
function restartGame() {
    cancelAnimationFrame(animationId);
    clearInterval(timerInterval);

    gameRunning = false;
    gameOver = false;
    levelChanging = false;
    keys = {};

    score = 0;

    setupLevel1();

    message.textContent = "Restarted! Cycle steam valves [E / Click] to sterilize all 3 trays.";
    ensureAudio();
    startAmbient();
    startGameLoop();
}

// Button events
startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", restartGame);
soundBtn.addEventListener("click", toggleSound);

// Initial game setup
setupLevel1();
drawGame();

message.textContent = "Press Start to begin your mission.";
updateSoundButton();
