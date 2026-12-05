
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

