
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

