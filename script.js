/**
 * STREET HOOPS 1v1 - LOCAL TWO PLAYER
 * Possession model: dead ball -> check ball -> live -> loose.
 */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const COURT_WIDTH = 1000;
const COURT_HEIGHT = 800;
canvas.width = COURT_WIDTH;
canvas.height = COURT_HEIGHT;

// --- Game State & Constants ---
let appState = 'start';
let gameMode = 'menu'; // 'menu', 'single', 'local'
let gameState = 'deadBall'; // 'deadBall', 'checkBall', 'live', 'loose'
let score = { p1: 0, p2: 0 };
let gameTimer = 120;
let shotClock = 24;
let shotClockActive = false;

let possession = 'none'; // 'p1', 'p2', 'loose', 'check', 'none'
let nextPossession = 'p1';
let checker = 'p2';
let lastTouched = 'none';

let checkBallTimer = 0;
let possessionProtectionTimer = 0;
let pickupDelay = 0;
let deadBallTimer = 0;
let lastTimestamp = 0;
let announcerTimer = null;

const PLAYER_SPEED = 3.8;
const AI_SPEED = 3.35;
const SPRINT_MULT = 1.25;
const MAX_SCORE = 21;
const AI_REACTION_DELAY = 0.24;
const AI_SHOT_COOLDOWN = 1.1;
const CHECK_HOLD_TIME = 0.28;
const CHECK_PASS_TIME = 0.62;
const DEAD_BALL_DELAY = 0.45;
const PROTECTION_TIME = 1.0;
const PICKUP_DELAY = 0.35;
const STEAL_RANGE = 60;
const STEAL_COOLDOWN = 1.2;
const CROSSOVER_COOLDOWN = 1.2;
const SHOT_METER_BASE_SPEED = 0.020;
const SHOT_TARGET_START = 0.80;
const SHOT_TARGET_END = 0.88;
const SHOT_TARGET_CENTER = (SHOT_TARGET_START + SHOT_TARGET_END) / 2;

const SHOT_CONTEST = {
    heavy: { range: 30, penalty: 0.25, label: 'HEAVY CONTEST', meterSpeed: 1.6 },
    moderate: { range: 60, penalty: 0.15, label: 'CONTESTED', meterSpeed: 1.35 },
    light: { range: 95, penalty: 0.07, label: 'LIGHT CONTEST', meterSpeed: 1.15 },
    open: { range: Infinity, penalty: 0, label: 'OPEN', meterSpeed: 1 }
};

const hoop = { x: COURT_WIDTH / 2, y: 100, radius: 45 };

const checkPass = {
    active: false,
    elapsed: 0,
    fromX: 0,
    fromY: 0,
    fromZ: 0,
    toX: 0,
    toY: 0,
    toZ: 0
};

const controls = {
    p1: {
        up: 'KeyW',
        down: 'KeyS',
        left: 'KeyA',
        right: 'KeyD',
        shoot: 'KeyF',
        steal: 'KeyG',
        crossover: 'KeyH',
        sprint: 'ShiftLeft'
    },
    p2: {
        up: 'ArrowUp',
        down: 'ArrowDown',
        left: 'ArrowLeft',
        right: 'ArrowRight',
        shoot: 'KeyL',
        steal: 'KeyK',
        crossover: 'KeyJ',
        sprint: 'ShiftRight'
    }
};

// --- Classes ---

class Player {
    constructor(id, x, y, color, accent, name) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.radius = 35;
        this.color = color;
        this.accent = accent;
        this.name = name;
        this.speed = PLAYER_SPEED;
        this.hasBall = false;
        this.ballHand = id === 'p1' ? 1 : -1;

        this.stealCooldown = 0;
        this.crossoverCooldown = 0;
        this.isCrossoverActive = false;
        this.crossoverTimer = 0;
        this.protectionTimer = 0;
        this.stunTimer = 0;
        this.contestTimer = 0;

        this.facingDir = { x: 0, y: -1 };
    }

    update(dt) {
        const seconds = dt / 1000;

        if (this.stealCooldown > 0) this.stealCooldown = Math.max(0, this.stealCooldown - seconds);
        if (this.crossoverCooldown > 0) this.crossoverCooldown = Math.max(0, this.crossoverCooldown - seconds);
        if (this.protectionTimer > 0) this.protectionTimer = Math.max(0, this.protectionTimer - seconds);
        if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - seconds);
        if (this.contestTimer > 0) this.contestTimer = Math.max(0, this.contestTimer - seconds);

        if (this.isCrossoverActive) {
            this.crossoverTimer = Math.max(0, this.crossoverTimer - seconds);
            if (this.crossoverTimer <= 0) this.isCrossoverActive = false;
        }
    }

    draw() {
        const facingLength = Math.hypot(this.facingDir.x, this.facingDir.y) || 1;
        const forward = {
            x: this.facingDir.x / facingLength,
            y: this.facingDir.y / facingLength
        };
        const side = { x: -forward.y, y: forward.x };
        const contesting = this.contestTimer > 0;

        if (this.isCrossoverActive) {
            ctx.beginPath();
            ctx.arc(this.x - side.x * this.ballHand * 28, this.y - side.y * this.ballHand * 28, this.radius, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.15)';
            ctx.fill();
        }

        ctx.beginPath();
        ctx.ellipse(this.x, this.y + 12, this.radius, this.radius / 2, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.32)';
        ctx.fill();

        this.drawFeet(side, forward);

        let ox = 0;
        let oy = 0;
        if (this.stunTimer > 0) {
            ox = (Math.random() - 0.5) * 6;
            oy = (Math.random() - 0.5) * 6;
        }

        this.drawArms(side, forward, ox, oy, contesting);
        this.drawBody(ox, oy);

        ctx.fillStyle = '#fff';
        ctx.font = 'bold 15px Outfit';
        ctx.textAlign = 'center';
        ctx.fillText(this.name, this.x, this.y - this.radius - 12);
    }

    drawFeet(side, forward) {
        const footY = this.y + this.radius * 0.74;
        ctx.fillStyle = '#11141c';

        [-1, 1].forEach(mult => {
            ctx.save();
            ctx.translate(
                this.x + side.x * 16 * mult + forward.x * 8,
                footY + side.y * 16 * mult + forward.y * 8
            );
            ctx.rotate(Math.atan2(forward.y, forward.x));
            ctx.beginPath();
            ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });
    }

    drawArms(side, forward, ox, oy, contesting) {
        const skin = '#ffd0a1';
        const armStroke = '#f2b982';
        const shoulderY = this.y - 8 + oy;
        const handLift = contesting ? -42 : -5;
        const reach = contesting ? 28 : 36;

        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.strokeStyle = armStroke;

        [-1, 1].forEach(mult => {
            const shoulder = {
                x: this.x + ox + side.x * 24 * mult,
                y: shoulderY + side.y * 24 * mult
            };
            const hand = {
                x: this.x + ox + side.x * reach * mult + forward.x * 21,
                y: this.y + oy + side.y * reach * mult + forward.y * 8 + handLift
            };

            ctx.beginPath();
            ctx.moveTo(shoulder.x, shoulder.y);
            ctx.lineTo(hand.x, hand.y);
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(hand.x, hand.y, 7, 0, Math.PI * 2);
            ctx.fillStyle = skin;
            ctx.fill();
        });
    }

    drawBody(ox, oy) {
        const protectedHandler = this.protectionTimer > 0 && gameState === 'live';

        ctx.beginPath();
        ctx.ellipse(this.x + ox, this.y + oy, this.radius * 0.82, this.radius, 0, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.strokeStyle = protectedHandler ? '#00e5ff' : '#fff';
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.fillStyle = this.accent;
        ctx.fillRect(this.x - 13 + ox, this.y - 14 + oy, 26, 6);
        ctx.fillRect(this.x - 9 + ox, this.y - 2 + oy, 18, 6);

        ctx.beginPath();
        ctx.arc(this.x + ox, this.y - 32 + oy, 13, 0, Math.PI * 2);
        ctx.fillStyle = '#f1c69b';
        ctx.fill();

        ctx.fillStyle = '#1b1d29';
        ctx.beginPath();
        ctx.ellipse(this.x + ox, this.y - 42 + oy, 13, 5, 0, 0, Math.PI * 2);
        ctx.fill();
    }
}

class Ball {
    constructor() {
        this.radius = 18;
        this.reset();
    }

    reset() {
        this.x = COURT_WIDTH / 2;
        this.y = COURT_HEIGHT / 2;
        this.z = 0;
        this.velX = 0;
        this.velY = 0;
        this.velZ = 0;
        this.owner = null;
        this.isFlying = false;
        this.shotBy = null;
        this.pendingPoints = 2;
        this.forceMiss = false;
        this.guaranteedMake = false;
        this.shotFeedback = '';
    }

    update(dt) {
        const frameScale = getFrameScale(dt);

        if (this.owner) {
            if (gameState === 'checkBall') {
                const receiver = getPlayerById(nextPossession);
                const hand = getCheckHandPoint(this.owner, receiver);
                this.x = hand.x;
                this.y = hand.y;
                this.z = hand.z;
                return;
            }

            const hand = getDribbleHandPoint(this.owner);
            const time = Date.now() * 0.008;
            this.x = hand.x;
            this.y = hand.y + Math.sin(time) * 8;
            this.z = Math.abs(Math.sin(time * 1.5)) * 24;
            return;
        }

        if (gameState === 'checkBall') return;

        if (this.isFlying) {
            this.x += this.velX * frameScale;
            this.y += this.velY * frameScale;
            this.z += this.velZ * frameScale;
            this.velZ -= 0.45 * frameScale;

            if (this.z < 0) {
                this.z = 0;
                this.velZ = -this.velZ * 0.4;
                this.velX *= Math.pow(0.92, frameScale);
                this.velY *= Math.pow(0.92, frameScale);

                if (Math.abs(this.velZ) < 1) this.isFlying = false;
            }

            if (
                (gameState === 'live' || gameState === 'loose') &&
                (this.x < 25 || this.x > COURT_WIDTH - 25 || this.y < 25 || this.y > COURT_HEIGHT - 25)
            ) {
                handleOutOfBounds();
            }
        }
    }

    draw() {
        ctx.beginPath();
        ctx.arc(this.x, this.y + 10, this.radius * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fill();

        const dr = this.radius * (1 + this.z / 300);
        ctx.beginPath();
        ctx.arc(this.x, this.y - this.z, dr, 0, Math.PI * 2);
        const grad = ctx.createRadialGradient(
            this.x - dr / 3,
            this.y - this.z - dr / 3,
            dr / 4,
            this.x,
            this.y - this.z,
            dr
        );
        grad.addColorStop(0, '#ff9d00');
        grad.addColorStop(1, '#ff4d00');
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = '#331300';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
}

// --- Instances ---
const p1 = new Player('p1', COURT_WIDTH / 2 - 75, 650, '#ff6b00', '#ffd166', 'PLAYER 1');
const p2 = new Player('p2', COURT_WIDTH / 2 + 75, 650, '#00e5ff', '#ff4f9a', 'PLAYER 2');
const players = [p1, p2];
const ball = new Ball();

const keys = {};
let shooting = { active: false, shooter: null, power: 0, dir: 1 };
let aiDecisionTimer = 0;
let aiShotCooldown = 0;
let aiTarget = { x: p2.x, y: p2.y };

window.addEventListener('keydown', e => {
    keys[e.code] = true;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
    }

    if (e.code === 'KeyP' && appState !== 'start' && appState !== 'gameOver') togglePause();
    if (e.code === 'KeyR' && appState !== 'start') restartMatch();

    if (!e.repeat && appState === 'playing' && gameState === 'live') {
        if (e.code === controls.p1.crossover) performCrossover(p1);
        if (gameMode === 'local' && e.code === controls.p2.crossover) performCrossover(p2);
    }
});

window.addEventListener('keyup', e => {
    keys[e.code] = false;
});

// --- Helpers ---

function getFrameScale(dt) {
    return Math.min(dt / 16.67, 2);
}

function distance(x1, y1, x2, y2) {
    return Math.hypot(x1 - x2, y1 - y2);
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function getPlayerById(id) {
    return id === 'p1' ? p1 : p2;
}

function getOpponentId(id) {
    return id === 'p1' ? 'p2' : 'p1';
}

function getOpponent(player) {
    return player.id === 'p1' ? p2 : p1;
}

function isSinglePlayer() {
    return gameMode === 'single';
}

function isLocalTwoPlayer() {
    return gameMode === 'local';
}

function isHumanControlled(player) {
    return isLocalTwoPlayer() || player.id === 'p1';
}

function getPlayerLabel(id) {
    if (id === 'p2' && isSinglePlayer()) return 'RIVAL';
    return id.toUpperCase();
}

function getSurfaceDistance(a, b) {
    return Math.max(0, distance(a.x, a.y, b.x, b.y) - a.radius - b.radius);
}

function getDirectionVectors(player) {
    const len = Math.hypot(player.facingDir.x, player.facingDir.y) || 1;
    const forward = { x: player.facingDir.x / len, y: player.facingDir.y / len };
    return {
        forward,
        side: { x: -forward.y, y: forward.x }
    };
}

function getDribbleHandPoint(player) {
    const { forward, side } = getDirectionVectors(player);
    const handSide = player.ballHand;
    return {
        x: player.x + side.x * 36 * handSide + forward.x * 14,
        y: player.y + side.y * 20 * handSide + forward.y * 10,
        z: 14
    };
}

function getCheckHandPoint(holder, receiver) {
    const dx = receiver.x - holder.x;
    const dy = receiver.y - holder.y;
    const dist = Math.hypot(dx, dy) || 1;
    return {
        x: holder.x + (dx / dist) * 34,
        y: holder.y + (dy / dist) * 24,
        z: 18
    };
}

function getReceivePoint(receiver, holder) {
    const dx = holder.x - receiver.x;
    const dy = holder.y - receiver.y;
    const dist = Math.hypot(dx, dy) || 1;
    return {
        x: receiver.x + (dx / dist) * 32,
        y: receiver.y + (dy / dist) * 20,
        z: 18
    };
}

function clampPlayers() {
    players.forEach(player => {
        player.x = Math.max(player.radius, Math.min(COURT_WIDTH - player.radius, player.x));
        player.y = Math.max(player.radius, Math.min(COURT_HEIGHT - player.radius, player.y));
    });
}

function calculateShotContest(shooter, defender) {
    const defenderDistance = getSurfaceDistance(shooter, defender);

    if (defenderDistance <= SHOT_CONTEST.heavy.range) {
        return { ...SHOT_CONTEST.heavy, distance: defenderDistance };
    }
    if (defenderDistance <= SHOT_CONTEST.moderate.range) {
        return { ...SHOT_CONTEST.moderate, distance: defenderDistance };
    }
    if (defenderDistance <= SHOT_CONTEST.light.range) {
        return { ...SHOT_CONTEST.light, distance: defenderDistance };
    }

    return { ...SHOT_CONTEST.open, distance: defenderDistance };
}

function getShotChance(quality, contestPenalty) {
    const timingChance = 0.18 + quality * 0.78;
    return clamp(timingChance - contestPenalty, 0.08, 0.95);
}

function getShotQuality(releasePower) {
    return clamp(1 - Math.abs(releasePower - SHOT_TARGET_CENTER) / 0.48, 0, 1);
}

function isPerfectRelease(releasePower) {
    return releasePower >= SHOT_TARGET_START && releasePower <= SHOT_TARGET_END;
}

function getTimingLabel(releasePower, quality, perfect) {
    if (perfect) return 'Perfect';
    if (releasePower === null || releasePower === undefined) return quality >= 0.62 ? 'Perfect' : 'Early';
    return releasePower < SHOT_TARGET_CENTER ? 'Early' : 'Late';
}

function buildShotFeedback(timingLabel, contestLabel, made) {
    return `${timingLabel} · ${contestLabel} · ${made ? 'MADE' : 'MISSED'}`;
}

function clearLiveActions() {
    shooting.active = false;
    shooting.shooter = null;
    document.getElementById('meter-container').classList.add('hidden');
    players.forEach(player => {
        player.isCrossoverActive = false;
    });
}

function resetPlayersToCheckPositions() {
    const offense = getPlayerById(nextPossession);
    const defense = getPlayerById(checker);

    offense.x = COURT_WIDTH / 2;
    offense.y = 565;
    offense.facingDir = { x: 0, y: -1 };

    defense.x = COURT_WIDTH / 2;
    defense.y = 445;
    defense.facingDir = { x: 0, y: 1 };
}

function placeBallNearChecker() {
    const holder = getPlayerById(checker);
    const receiver = getPlayerById(nextPossession);
    const hand = getCheckHandPoint(holder, receiver);
    ball.x = hand.x;
    ball.y = hand.y;
    ball.z = hand.z;
}

// --- Main Flow ---

function startGame(mode = gameMode === 'menu' ? 'local' : gameMode) {
    gameMode = mode === 'single' ? 'single' : 'local';
    appState = 'playing';
    score = { p1: 0, p2: 0 };
    gameTimer = 120;
    shotClock = 24;
    lastTimestamp = 0;
    aiDecisionTimer = 0;
    aiShotCooldown = 0;
    aiTarget = { x: p2.x, y: p2.y };
    Object.keys(keys).forEach(code => {
        keys[code] = false;
    });

    document.getElementById('overlay').classList.add('hidden');
    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('game-over-screen').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    document.getElementById('skills-ui').classList.remove('hidden');
    document.getElementById('p2-skill').classList.toggle('hidden', isSinglePlayer());

    p1.name = 'PLAYER 1';
    p2.name = isSinglePlayer() ? 'RIVAL' : 'PLAYER 2';

    startDeadBall('p1', 0.25);
    updateUI();
}

function restartMatch() {
    startGame();
}

function exitToMenu() {
    appState = 'start';
    gameMode = 'menu';
    gameState = 'deadBall';
    score = { p1: 0, p2: 0 };
    possession = 'none';
    nextPossession = 'p1';
    checker = 'p2';
    lastTouched = 'none';
    shotClockActive = false;
    shotClock = 24;
    gameTimer = 120;
    possessionProtectionTimer = 0;
    pickupDelay = 0;
    deadBallTimer = 0;
    checkBallTimer = 0;
    aiDecisionTimer = 0;
    aiShotCooldown = 0;
    Object.keys(keys).forEach(code => {
        keys[code] = false;
    });

    players.forEach(player => {
        player.hasBall = false;
        player.protectionTimer = 0;
        player.stunTimer = 0;
        player.isCrossoverActive = false;
        player.crossoverCooldown = 0;
        player.stealCooldown = 0;
        player.contestTimer = 0;
    });

    p1.name = 'PLAYER 1';
    p2.name = 'PLAYER 2';
    ball.reset();
    clearLiveActions();

    document.getElementById('hud').classList.add('hidden');
    document.getElementById('skills-ui').classList.add('hidden');
    document.getElementById('p2-skill').classList.remove('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('game-over-screen').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    document.getElementById('overlay').classList.remove('hidden');
    updateUI();
}

function togglePause() {
    if (appState === 'playing') {
        appState = 'paused';
        document.getElementById('pause-screen').classList.remove('hidden');
        document.getElementById('game-over-screen').classList.add('hidden');
        document.getElementById('start-screen').classList.add('hidden');
        document.getElementById('overlay').classList.remove('hidden');
    } else if (appState === 'paused') {
        appState = 'playing';
        document.getElementById('overlay').classList.add('hidden');
        document.getElementById('pause-screen').classList.add('hidden');
    }
}

function startDeadBall(whoGetsBall, delay = DEAD_BALL_DELAY) {
    nextPossession = whoGetsBall === 'p2' ? 'p2' : 'p1';
    checker = getOpponentId(nextPossession);
    gameState = 'deadBall';
    possession = 'none';
    shotClockActive = false;
    shotClock = 24;
    possessionProtectionTimer = 0;
    pickupDelay = 0;
    deadBallTimer = delay;
    checkBallTimer = 0;
    checkPass.active = false;
    aiDecisionTimer = 0;
    aiShotCooldown = 0;

    players.forEach(player => {
        player.hasBall = false;
        player.protectionTimer = 0;
        player.stunTimer = 0;
        player.isCrossoverActive = false;
    });

    ball.reset();
    clearLiveActions();
    resetPlayersToCheckPositions();
    placeBallNearChecker();
    updateUI();
}

function startCheckBall() {
    gameState = 'checkBall';
    possession = 'check';
    checkBallTimer = 0;
    checkPass.active = false;

    resetPlayersToCheckPositions();
    players.forEach(player => {
        player.hasBall = false;
    });

    const holder = getPlayerById(checker);
    holder.hasBall = true;
    ball.owner = holder;
    ball.isFlying = false;
    ball.shotBy = null;

    announce('CHECK BALL', 'neutral');
}

function beginCheckPass() {
    const holder = getPlayerById(checker);
    const receiver = getPlayerById(nextPossession);
    const target = getReceivePoint(receiver, holder);

    holder.hasBall = false;
    ball.owner = null;

    checkPass.active = true;
    checkPass.elapsed = 0;
    checkPass.fromX = ball.x;
    checkPass.fromY = ball.y;
    checkPass.fromZ = ball.z;
    checkPass.toX = target.x;
    checkPass.toY = target.y;
    checkPass.toZ = target.z;
}

function completeCheckBall() {
    const receiver = getPlayerById(nextPossession);
    const defender = getPlayerById(checker);

    checkPass.active = false;
    receiver.hasBall = true;
    defender.hasBall = false;
    ball.owner = receiver;
    ball.isFlying = false;
    ball.shotBy = null;
    ball.forceMiss = false;

    gameState = 'live';
    possession = nextPossession;
    lastTouched = nextPossession;
    shotClock = 24;
    shotClockActive = true;

    possessionProtectionTimer = PROTECTION_TIME;
    receiver.protectionTimer = PROTECTION_TIME;
    defender.protectionTimer = 0;
    defender.stealCooldown = Math.max(defender.stealCooldown, 0.8);

    announce(`${getPlayerLabel(nextPossession)} BALL`, nextPossession);
    updateUI();
}

function updateDeadBall(dt) {
    deadBallTimer -= dt / 1000;
    if (deadBallTimer <= 0) startCheckBall();
}

function updateCheckBall(dt) {
    checkBallTimer += dt / 1000;

    if (!checkPass.active && checkBallTimer >= CHECK_HOLD_TIME) beginCheckPass();
    if (!checkPass.active) return;

    checkPass.elapsed += dt / 1000;
    const t = Math.min(1, checkPass.elapsed / CHECK_PASS_TIME);

    ball.x = checkPass.fromX + (checkPass.toX - checkPass.fromX) * t;
    ball.y = checkPass.fromY + (checkPass.toY - checkPass.fromY) * t;
    ball.z = checkPass.fromZ + (checkPass.toZ - checkPass.fromZ) * t + Math.sin(t * Math.PI) * 12;

    if (t >= 1) completeCheckBall();
}

// --- Gameplay ---

function update(dt) {
    if (appState !== 'playing') return;

    players.forEach(player => player.update(dt));

    if (gameState === 'deadBall') {
        updateDeadBall(dt);
        updateUI();
        return;
    }

    if (gameState === 'checkBall') {
        updateCheckBall(dt);
        ball.update(dt);
        updateUI();
        return;
    }

    const seconds = dt / 1000;
    const frameScale = getFrameScale(dt);

    gameTimer -= seconds;
    if (gameTimer <= 0) {
        endGame();
        return;
    }

    if (possessionProtectionTimer > 0) {
        possessionProtectionTimer = Math.max(0, possessionProtectionTimer - seconds);
    }

    if (pickupDelay > 0) {
        pickupDelay = Math.max(0, pickupDelay - seconds);
    }

    if (shotClockActive && gameState === 'live') {
        shotClock -= seconds;
        if (shotClock <= 0) {
            handleShotClockViolation();
            updateUI();
            return;
        }
    }

    updatePlayerMovement(frameScale);
    updateShooting(frameScale);
    updateSteals();
    updateAI(dt, frameScale);

    ball.update(dt);
    checkCollisions();

    if (ball.shotBy && !ball.isFlying && gameState === 'live') handleMissedShot();
    if (gameState === 'loose') checkPossession();

    checkBallHolderBounds();
    updateUI();
}

function updatePlayerMovement(frameScale) {
    players.forEach(player => {
        if (!isHumanControlled(player)) return;
        if (player.stunTimer > 0) return;

        const c = controls[player.id];
        let mx = 0;
        let my = 0;

        if (keys[c.up]) my -= 1;
        if (keys[c.down]) my += 1;
        if (keys[c.left]) mx -= 1;
        if (keys[c.right]) mx += 1;

        if (mx === 0 && my === 0) return;

        const len = Math.hypot(mx, my);
        let speed = PLAYER_SPEED;
        if ((gameState === 'live' || gameState === 'loose') && keys[c.sprint]) speed *= SPRINT_MULT;
        if (gameState === 'live' && player.isCrossoverActive) speed *= 1.18;

        player.x += (mx / len) * speed * frameScale;
        player.y += (my / len) * speed * frameScale;
        player.facingDir = { x: mx / len, y: my / len };
    });

    clampPlayers();
}

function updateShooting(frameScale) {
    if (gameState !== 'live') {
        if (shooting.active) clearLiveActions();
        return;
    }

    if (shooting.active) {
        const shooter = shooting.shooter;
        if (!shooter || !shooter.hasBall || possession !== shooter.id) {
            clearLiveActions();
            return;
        }

        const contest = calculateShotContest(shooter, getOpponent(shooter));
        shooting.power += SHOT_METER_BASE_SPEED * contest.meterSpeed * frameScale * shooting.dir;
        if (shooting.power > 1) {
            shooting.power = 1;
            shooting.dir = -1;
        }
        if (shooting.power < 0) {
            shooting.power = 0;
            shooting.dir = 1;
        }

        document.getElementById('meter-fill').style.width = `${shooting.power * 100}%`;

        if (!keys[controls[shooter.id].shoot]) releaseShot(shooter);
        return;
    }

    players.forEach(player => {
        if (shooting.active) return;
        if (!isHumanControlled(player)) return;
        if (player.hasBall && possession === player.id && keys[controls[player.id].shoot]) {
            startShooting(player);
        }
    });
}

function startShooting(shooter) {
    if (gameState !== 'live' || !shooter.hasBall || possession !== shooter.id) return;

    shooting.active = true;
    shooting.shooter = shooter;
    shooting.power = 0;
    shooting.dir = 1;

    const meter = document.getElementById('meter-container');
    meter.classList.remove('hidden');
    meter.querySelector('.meter-label').innerText = `${shooter.id.toUpperCase()} RELEASE`;
}

function releaseShot(shooter) {
    if (gameState !== 'live' || !shooter.hasBall || possession !== shooter.id) {
        clearLiveActions();
        return;
    }

    const releasePower = shooting.power;
    const quality = getShotQuality(releasePower);
    const perfect = isPerfectRelease(releasePower);
    shootBall(shooter, quality, releasePower, perfect);
    if (perfect) announce('Perfect', shooter.id);
    clearLiveActions();
}

function shootBall(shooter, quality = 0.9, releasePower = null, perfectRelease = false) {
    const defender = getOpponent(shooter);
    const contest = calculateShotContest(shooter, defender);
    const shotChance = getShotChance(quality, contest.penalty);
    const madeShot = perfectRelease || Math.random() <= shotChance;
    const missSeverity = clamp(1 - shotChance + contest.penalty, 0.15, 0.9);
    const timingLabel = getTimingLabel(releasePower, quality, perfectRelease);

    shooter.hasBall = false;
    shooter.protectionTimer = 0;
    possessionProtectionTimer = 0;

    defender.contestTimer = 0.65;

    ball.owner = null;
    ball.isFlying = true;
    ball.shotBy = shooter.id;
    ball.pendingPoints = getShotValue(shooter);
    ball.forceMiss = !madeShot;
    ball.guaranteedMake = perfectRelease;
    ball.shotFeedback = perfectRelease
        ? 'Perfect · MADE'
        : buildShotFeedback(timingLabel, contest.label, madeShot);
    lastTouched = shooter.id;
    shotClockActive = false;

    ball.velX = (hoop.x - ball.x) / 45;
    ball.velY = (hoop.y - ball.y) / 45;
    ball.velZ = 11;

    if (!madeShot) {
        const missSide = Math.random() < 0.5 ? -1 : 1;
        ball.velX += missSide * (1.8 + missSeverity * 5);
        ball.velY += (Math.random() - 0.5) * (2.2 + missSeverity * 4.6);
    } else if (quality < 0.82) {
        ball.velX += (Math.random() - 0.5) * 1.1;
        ball.velY += (Math.random() - 0.5) * 1.1;
    }

    if (!perfectRelease && !madeShot) announce(ball.shotFeedback, shooter.id);
}

function getShotValue(shooter) {
    return Math.hypot(shooter.x - hoop.x, shooter.y - hoop.y) > 400 ? 3 : 2;
}

function performCrossover(player) {
    if (gameState !== 'live' || !player.hasBall || possession !== player.id || player.crossoverCooldown > 0) return;

    player.isCrossoverActive = true;
    player.crossoverTimer = 0.35;
    player.crossoverCooldown = CROSSOVER_COOLDOWN;
    player.ballHand *= -1;

    let bx = 0;
    let by = 0;

    if (isHumanControlled(player)) {
        const c = controls[player.id];
        if (keys[c.up]) by -= 1;
        if (keys[c.down]) by += 1;
        if (keys[c.left]) bx -= 1;
        if (keys[c.right]) bx += 1;
    }

    if (bx === 0 && by === 0) {
        bx = -player.facingDir.y * player.ballHand;
        by = player.facingDir.x * player.ballHand;
    }

    const len = Math.hypot(bx, by) || 1;
    const burst = 34;
    player.x += (bx / len) * burst;
    player.y += (by / len) * burst;
    player.facingDir = { x: bx / len, y: by / len };

    announce(`${getPlayerLabel(player.id)} CROSSOVER`, player.id);
    clampPlayers();
}

function updateSteals() {
    if (gameState !== 'live') return;

    players.forEach(stealer => {
        if (!isHumanControlled(stealer)) return;
        const defenderControls = controls[stealer.id];
        const target = getOpponent(stealer);

        if (!keys[defenderControls.steal]) return;
        if (!target.hasBall || possession !== target.id) return;
        if (stealer.stealCooldown > 0 || stealer.stunTimer > 0) return;
        if (target.protectionTimer > 0 || possessionProtectionTimer > 0) return;

        const d = getSurfaceDistance(stealer, target);
        if (d > STEAL_RANGE) return;

        const crossoverPenalty = target.isCrossoverActive ? 0.35 : 1;
        const proximityBonus = clamp((STEAL_RANGE - d) / STEAL_RANGE, 0, 1) * 0.12;
        const stealChance = (0.20 + proximityBonus) * crossoverPenalty;

        stealer.stealCooldown = STEAL_COOLDOWN;

        if (Math.random() < stealChance) {
            takePossession(stealer, `${getPlayerLabel(stealer.id)} STEAL`);
        } else {
            stealer.stunTimer = 0.28;
        }
    });
}

function updateAI(dt, frameScale) {
    if (!isSinglePlayer() || (gameState !== 'live' && gameState !== 'loose')) return;

    const ai = p2;
    const human = p1;
    const seconds = dt / 1000;

    if (ai.stunTimer > 0) return;

    aiShotCooldown = Math.max(0, aiShotCooldown - seconds);
    aiDecisionTimer -= seconds;

    if (aiDecisionTimer <= 0) {
        aiDecisionTimer = AI_REACTION_DELAY;
        updateAIDecision(ai, human);
    }

    moveAIToward(ai, aiTarget, frameScale);
}

function updateAIDecision(ai, human) {
    if (gameState === 'loose') {
        aiTarget = { x: ball.x, y: ball.y };
        return;
    }

    if (ai.hasBall && possession === ai.id) {
        decideAIOffense(ai, human);
        return;
    }

    if (human.hasBall && possession === human.id) {
        decideAIDefense(ai, human);
    }
}

function decideAIOffense(ai, human) {
    const hoopDist = distance(ai.x, ai.y, hoop.x, hoop.y);
    const defenderGap = getSurfaceDistance(ai, human);
    const contest = calculateShotContest(ai, human);
    const closeEnough = hoopDist < 315 || ai.y < 365;
    const decentLook = contest.penalty <= SHOT_CONTEST.light.penalty || hoopDist < 255;

    if (
        aiShotCooldown <= 0 &&
        closeEnough &&
        decentLook &&
        Math.random() < (contest.penalty === 0 ? 0.72 : 0.42)
    ) {
        aiShotCooldown = AI_SHOT_COOLDOWN;
        const quality = 0.76 + Math.random() * 0.2;
        shootBall(ai, quality);
        return;
    }

    if (defenderGap < 72 && ai.crossoverCooldown <= 0 && Math.random() < 0.24) {
        performCrossover(ai);
    }

    const sideStep = defenderGap < 82 ? ai.ballHand * 95 : ai.ballHand * 35;
    aiTarget = {
        x: clamp(hoop.x + sideStep, 105, COURT_WIDTH - 105),
        y: clamp(305 + Math.sin(Date.now() * 0.002) * 42, 235, 410)
    };
}

function decideAIDefense(ai, human) {
    const hoopDx = hoop.x - human.x;
    const hoopDy = hoop.y - human.y;
    const hoopDist = Math.hypot(hoopDx, hoopDy) || 1;
    const cushion = human.isCrossoverActive ? 128 : 98;
    const wobble = Math.sin(Date.now() * 0.003) * 22;

    aiTarget = {
        x: clamp(human.x + (hoopDx / hoopDist) * cushion + wobble, ai.radius, COURT_WIDTH - ai.radius),
        y: clamp(human.y + (hoopDy / hoopDist) * cushion, ai.radius, COURT_HEIGHT - ai.radius)
    };

    attemptAISteal(ai, human);
}

function attemptAISteal(ai, human) {
    if (!human.hasBall || possession !== human.id) return;
    if (ai.stealCooldown > 0 || human.protectionTimer > 0 || possessionProtectionTimer > 0) return;

    const d = getSurfaceDistance(ai, human);
    if (d > STEAL_RANGE) return;

    ai.stealCooldown = STEAL_COOLDOWN + 0.35;

    const crossoverPenalty = human.isCrossoverActive ? 0.35 : 1;
    const proximityBonus = clamp((STEAL_RANGE - d) / STEAL_RANGE, 0, 1) * 0.08;
    const stealChance = (0.08 + proximityBonus) * crossoverPenalty;

    if (Math.random() < stealChance) {
        takePossession(ai, 'RIVAL STEAL');
    } else {
        ai.stunTimer = 0.16;
    }
}

function moveAIToward(ai, target, frameScale) {
    const dx = target.x - ai.x;
    const dy = target.y - ai.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= 8) return;

    const looseBoost = gameState === 'loose' ? 1.03 : 1;
    const step = AI_SPEED * looseBoost * frameScale;
    ai.x += (dx / dist) * step;
    ai.y += (dy / dist) * step;
    ai.facingDir = { x: dx / dist, y: dy / dist };
    clampPlayers();
}

function checkPossession() {
    if (gameState !== 'loose' || ball.owner || ball.isFlying || pickupDelay > 0) return;

    const d1 = distance(p1.x, p1.y, ball.x, ball.y);
    const d2 = distance(p2.x, p2.y, ball.x, ball.y);

    if (d1 < d2 && d1 < 65) {
        takePossession(p1, `${getPlayerLabel('p1')} REBOUND`);
    } else if (d2 < d1 && d2 < 65) {
        takePossession(p2, `${getPlayerLabel('p2')} REBOUND`);
    } else if (d1 < 65) {
        takePossession(p1, `${getPlayerLabel('p1')} REBOUND`);
    }
}

function takePossession(player, msg) {
    if (gameState !== 'live' && gameState !== 'loose') return;

    const other = getOpponent(player);

    if (ball.owner) ball.owner.hasBall = false;
    other.hasBall = false;
    other.protectionTimer = 0;

    ball.owner = player;
    ball.isFlying = false;
    ball.shotBy = null;
    ball.forceMiss = false;
    ball.guaranteedMake = false;
    ball.shotFeedback = '';

    player.hasBall = true;
    player.protectionTimer = PROTECTION_TIME;
    possessionProtectionTimer = PROTECTION_TIME;
    possession = player.id;
    lastTouched = player.id;
    gameState = 'live';
    shotClock = 24;
    shotClockActive = true;
    pickupDelay = 0;

    if (msg) announce(msg, player.id);
}

function checkCollisions() {
    if (gameState === 'live' && ball.isFlying && ball.shotBy && ball.velZ < 0) {
        const d = Math.hypot(ball.x - hoop.x, ball.y - hoop.y);
        const perfectMakeWindow = ball.guaranteedMake && d < hoop.radius * 1.5 && ball.z < 80;
        const normalMakeWindow = !ball.forceMiss && d < hoop.radius && ball.z < 40;
        if (perfectMakeWindow || normalMakeWindow) scored();
    }

    if (gameState !== 'live' && gameState !== 'loose') return;

    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    const minDist = p1.radius + p2.radius;
    if (dist > 0 && dist < minDist) {
        const overlap = minDist - dist;
        const dx = (p1.x - p2.x) / dist;
        const dy = (p1.y - p2.y) / dist;
        p1.x += dx * overlap * 0.5;
        p1.y += dy * overlap * 0.5;
        p2.x -= dx * overlap * 0.5;
        p2.y -= dy * overlap * 0.5;
        clampPlayers();
    }
}

function scored() {
    if (gameState !== 'live' || !ball.shotBy) return;

    const scorer = ball.shotBy;
    const pts = ball.pendingPoints;
    score[scorer] = Math.min(MAX_SCORE, score[scorer] + pts);

    announce(ball.shotFeedback || (pts === 3 ? '3 POINTER' : 'BUCKET'), scorer);
    if (score[scorer] >= MAX_SCORE) {
        endGame();
        return;
    }
    startDeadBall(getOpponentId(scorer), 0.75);
}

function handleMissedShot() {
    if (!ball.shotBy) return;

    const shooter = ball.shotBy;
    ball.shotBy = null;
    ball.pendingPoints = 2;
    ball.forceMiss = false;
    const missFeedback = ball.shotFeedback;
    ball.guaranteedMake = false;
    ball.shotFeedback = '';
    ball.owner = null;
    gameState = 'loose';
    possession = 'loose';
    shotClockActive = false;
    pickupDelay = PICKUP_DELAY;
    announce(missFeedback || 'REBOUND', missFeedback ? shooter : 'neutral');
}

function handleShotClockViolation() {
    if (gameState !== 'live') return;

    const current = possession === 'p2' ? 'p2' : 'p1';
    announce('SHOT CLOCK', current);
    startDeadBall(getOpponentId(current), 0.55);
}

function handleOutOfBounds() {
    if (gameState === 'deadBall' || gameState === 'checkBall') return;

    const next = lastTouched === 'p1' ? 'p2' : 'p1';
    announce('OUT OF BOUNDS', lastTouched);
    startDeadBall(next, 0.55);
}

function checkBallHolderBounds() {
    if (gameState !== 'live') return;

    players.forEach(player => {
        if (
            player.hasBall &&
            (player.x <= player.radius || player.x >= COURT_WIDTH - player.radius ||
                player.y <= player.radius || player.y >= COURT_HEIGHT - player.radius)
        ) {
            lastTouched = player.id;
            handleOutOfBounds();
        }
    });
}

// --- UI ---

function updateUI() {
    document.getElementById('p1-label').innerText = 'P1';
    document.getElementById('p2-label').innerText = isSinglePlayer() ? 'RIVAL' : 'P2';
    document.getElementById('p1-score').innerText = score.p1.toString().padStart(2, '0');
    document.getElementById('p2-score').innerText = score.p2.toString().padStart(2, '0');
    document.getElementById('timer').innerText =
        `${Math.floor(Math.max(0, gameTimer) / 60)}:${Math.floor(Math.max(0, gameTimer) % 60).toString().padStart(2, '0')}`;
    document.getElementById('shot-clock').innerText = Math.ceil(Math.max(0, shotClock));

    const pDisp = document.getElementById('possession-display');
    if (gameState === 'deadBall') {
        pDisp.innerText = 'DEAD BALL';
    } else if (gameState === 'checkBall') {
        pDisp.innerText = 'CHECK BALL';
    } else if (gameState === 'loose') {
        pDisp.innerText = 'LOOSE BALL';
    } else if (possession === 'p1') {
        pDisp.innerText = 'P1 BALL';
    } else if (possession === 'p2') {
        pDisp.innerText = `${getPlayerLabel('p2')} BALL`;
    } else {
        pDisp.innerText = 'LIVE';
    }

    const protectedHandler = gameState === 'live' && possessionProtectionTimer > 0;
    document.getElementById('protection-indicator').classList.toggle('hidden', !protectedHandler);

    const p1Cd = (p1.crossoverCooldown / CROSSOVER_COOLDOWN) * 100;
    const p2Cd = (p2.crossoverCooldown / CROSSOVER_COOLDOWN) * 100;
    document.getElementById('p1-crossover-cooldown').style.width = `${100 - clamp(p1Cd, 0, 100)}%`;
    document.getElementById('p2-crossover-cooldown').style.width = `${100 - clamp(p2Cd, 0, 100)}%`;
}

function announce(msg, owner = 'neutral') {
    const el = document.getElementById('announcer');
    el.innerText = msg;
    el.classList.remove('feedback-p1', 'feedback-p2', 'feedback-neutral', 'feedback-late', 'feedback-perfect', 'feedback-early');
    const timingClass = getFeedbackTimingClass(msg);
    if (timingClass) {
        el.classList.add(timingClass);
    } else {
        el.classList.add(owner === 'p1' ? 'feedback-p1' : owner === 'p2' ? 'feedback-p2' : 'feedback-neutral');
    }
    el.classList.remove('hidden');
    el.style.animation = 'none';
    el.offsetHeight;
    el.style.animation = null;

    if (announcerTimer) clearTimeout(announcerTimer);
    announcerTimer = setTimeout(() => el.classList.add('hidden'), 1200);
}

function getFeedbackTimingClass(msg) {
    const text = String(msg).toLowerCase();
    if (text.includes('late')) return 'feedback-late';
    if (text.includes('perfect')) return 'feedback-perfect';
    if (text.includes('early')) return 'feedback-early';
    return '';
}

function endGame() {
    appState = 'gameOver';
    shotClockActive = false;
    clearLiveActions();

    const resultText = score.p1 > score.p2 ? 'P1 WINS' : score.p1 < score.p2 ? `${getPlayerLabel('p2')} WINS` : 'DRAW';
    document.getElementById('result-text').innerText = resultText;
    document.getElementById('final-p1').innerText = score.p1;
    document.getElementById('final-p2').innerText = score.p2;

    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('game-over-screen').classList.remove('hidden');
    document.getElementById('overlay').classList.remove('hidden');
}

// --- Drawing ---

function draw() {
    ctx.clearRect(0, 0, COURT_WIDTH, COURT_HEIGHT);
    drawCourt();

    if (gameState === 'checkBall' && checkPass.active) drawCheckPassTrail();

    [p1, p2, ball].sort((a, b) => (a.y || 0) - (b.y || 0)).forEach(entity => entity.draw());
}

function drawCheckPassTrail() {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.24)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(checkPass.fromX, checkPass.fromY);
    ctx.lineTo(checkPass.toX, checkPass.toY);
    ctx.stroke();
    ctx.restore();
}

function drawCourt() {
    ctx.fillStyle = '#242832';
    ctx.fillRect(0, 0, COURT_WIDTH, COURT_HEIGHT);

    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, COURT_WIDTH - 40, COURT_HEIGHT - 40);

    ctx.beginPath();
    ctx.moveTo(20, 400);
    ctx.lineTo(980, 400);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(500, 100, 400, 0, Math.PI);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hoop.x, hoop.y, 170, 0, Math.PI);
    ctx.stroke();

    ctx.strokeStyle = '#ff3e3e';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(hoop.x, hoop.y, hoop.radius, 0, Math.PI * 2);
    ctx.stroke();
}

function loop(t) {
    if (!lastTimestamp) lastTimestamp = t;
    const dt = Math.min(t - lastTimestamp, 50);
    lastTimestamp = t;

    update(dt);
    draw();
    requestAnimationFrame(loop);
}

document.getElementById('single-btn').onclick = () => startGame('single');
document.getElementById('local-btn').onclick = () => startGame('local');
document.getElementById('resume-btn').onclick = togglePause;
document.getElementById('restart-btn-pause').onclick = restartMatch;
document.getElementById('exit-btn-pause').onclick = exitToMenu;
document.getElementById('rematch-btn').onclick = () => startGame();

document.getElementById('rules-btn').onclick = () => {
    document.getElementById('rules-panel').classList.toggle('hidden');
};

updateUI();
requestAnimationFrame(loop);
