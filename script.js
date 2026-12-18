"use strict";

/* =========================================================
   CONSTANTS & DATA
   ========================================================= */
const STORAGE_KEY = "memory_cards_game_v1";

const EMOJI_POOL = [
  "🚀", "🌟", "🔥", "💎", "🎧", "🎮",
  "🦊", "🐼", "🦁", "🦄", "🐙", "🦋",
  "🍕", "🍩", "🍓", "🍉", "🥑", "☕",
  "⚡", "🌈", "🎯", "🏆", "🧩", "🛸"
];

const LEVEL_BASE_PAIRS = {
  1: 4,  // 8 cards
  2: 6,  // 12 cards
  3: 8,  // 16 cards
  4: 10, // 20 cards
  5: 12  // 24 cards
};

const MISMATCH_DELAY_MS = 800;
const POINTS_PER_PAIR = 100;
const TIME_BONUS_MULTIPLIER = 10;
const MOVE_BONUS_MULTIPLIER = 25;

/* =========================================================
   DOM ELEMENTS
   ========================================================= */
const dom = {
  homeScreen: document.getElementById("home-screen"),
  gameScreen: document.getElementById("game-screen"),

  homeBestScore: document.getElementById("home-best-score"),
  homeHighestLevel: document.getElementById("home-highest-level"),
  homeTotalGames: document.getElementById("home-total-games"),
  homeTotalWins: document.getElementById("home-total-wins"),

  playBtn: document.getElementById("play-btn"),
  soundToggleBtn: document.getElementById("sound-toggle-btn"),
  soundIcon: document.getElementById("sound-icon"),
  soundLabel: document.getElementById("sound-label"),

  hudLevel: document.getElementById("hud-level"),
  hudTimerBox: document.getElementById("hud-timer-box"),
  hudTimer: document.getElementById("hud-timer"),
  hudScore: document.getElementById("hud-score"),
  hudMoves: document.getElementById("hud-moves"),

  cardGrid: document.getElementById("card-grid"),

  pauseBtn: document.getElementById("pause-btn"),
  restartBtn: document.getElementById("restart-btn"),
  homeBtn: document.getElementById("home-btn"),

  pauseModal: document.getElementById("pause-modal"),
  resumeBtn: document.getElementById("resume-btn"),
  pauseRestartBtn: document.getElementById("pause-restart-btn"),
  pauseHomeBtn: document.getElementById("pause-home-btn"),

  winModal: document.getElementById("win-modal"),
  winLevel: document.getElementById("win-level"),
  winScore: document.getElementById("win-score"),
  winMoves: document.getElementById("win-moves"),
  winTimeLeft: document.getElementById("win-time-left"),
  nextLevelBtn: document.getElementById("next-level-btn"),
  winHomeBtn: document.getElementById("win-home-btn"),

  gameoverModal: document.getElementById("gameover-modal"),
  gameoverScore: document.getElementById("gameover-score"),
  gameoverPairs: document.getElementById("gameover-pairs"),
  tryAgainBtn: document.getElementById("try-again-btn"),
  gameoverHomeBtn: document.getElementById("gameover-home-btn")
};

/* =========================================================
   GAME STATE
   ========================================================= */
const state = {
  level: 1,
  runBaseScore: 0,
  levelScore: 0,
  moves: 0,
  matchedPairs: 0,
  totalPairs: 4,
  timeLeft: 45,
  isPaused: false,
  isBoardLocked: false,
  firstCard: null,
  secondCard: null,
  timerId: null,
  mismatchTimeoutId: null,
  stats: {
    bestScore: 0,
    highestLevel: 1,
    totalGames: 0,
    totalWins: 0,
    soundEnabled: true
  }
};

/* =========================================================
   WEB AUDIO API SOUND ENGINE
   ========================================================= */
const SoundEngine = {
  ctx: null,

  getContext() {
    if (!state.stats.soundEnabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  },

  playTone(freq, duration, type = "sine", volume = 0.12, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  },

  playClick() {
    this.playTone(520, 0.07, "triangle", 0.09);
  },

  playFlip() {
    this.playTone(380, 0.08, "sine", 0.1);
  },

  playMatch() {
    this.playTone(523.25, 0.12, "sine", 0.12, 0);
    this.playTone(659.25, 0.16, "sine", 0.13, 0.08);
  },

  playMismatch() {
    this.playTone(260, 0.12, "sawtooth", 0.06, 0);
    this.playTone(200, 0.16, "sawtooth", 0.06, 0.1);
  },

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.22, "triangle", 0.13, idx * 0.09);
    });
  },

  playGameOver() {
    const notes = [360, 300, 240];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.22, "sawtooth", 0.07, idx * 0.12);
    });
  }
};

/* =========================================================
   LOCAL STORAGE HELPERS
   ========================================================= */
function loadStats() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed.bestScore === "number") state.stats.bestScore = parsed.bestScore;
    if (typeof parsed.highestLevel === "number") state.stats.highestLevel = Math.max(1, parsed.highestLevel);
    if (typeof parsed.totalGames === "number") state.stats.totalGames = parsed.totalGames;
    if (typeof parsed.totalWins === "number") state.stats.totalWins = parsed.totalWins;
    if (typeof parsed.soundEnabled === "boolean") state.stats.soundEnabled = parsed.soundEnabled;
  } catch {
    // Ignore storage errors (e.g. private mode restrictions)
  }
}

function saveStats() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.stats));
  } catch {
    // Ignore storage errors
  }
}

/* =========================================================
   UTILITY FUNCTIONS
   ========================================================= */
function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function shuffleArray(items) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getLevelConfig(level) {
  const pairs = LEVEL_BASE_PAIRS[level] ?? Math.min(EMOJI_POOL.length, 12 + (level - 5) * 2);
  const totalCards = pairs * 2;
  const timeLimit = 30 + pairs * 4 + Math.max(0, level - 1) * 3;
  return { pairs, totalCards, timeLimit };
}

function getGridDimensions(totalCards) {
  const isLandscape = window.innerWidth > window.innerHeight && window.innerWidth >= 640;
  let bestCols = 4;
  let bestRows = Math.ceil(totalCards / 4);

  if (totalCards === 8) {
    bestCols = isLandscape ? 4 : 2;
    bestRows = totalCards / bestCols;
  } else if (totalCards === 12) {
    bestCols = isLandscape ? 4 : 3;
    bestRows = totalCards / bestCols;
  } else if (totalCards === 16) {
    bestCols = 4;
    bestRows = 4;
  } else if (totalCards === 20) {
    bestCols = isLandscape ? 5 : 4;
    bestRows = totalCards / bestCols;
  } else if (totalCards === 24) {
    bestCols = isLandscape ? 6 : 4;
    bestRows = totalCards / bestCols;
  } else {
    bestCols = isLandscape ? 6 : 4;
    bestRows = Math.ceil(totalCards / bestCols);
  }

  return { cols: bestCols, rows: bestRows };
}

/* =========================================================
   UI & SCREEN UPDATES
   ========================================================= */
function updateHomeUI() {
  dom.homeBestScore.textContent = String(state.stats.bestScore);
  dom.homeHighestLevel.textContent = String(state.stats.highestLevel);
  dom.homeTotalGames.textContent = String(state.stats.totalGames);
  dom.homeTotalWins.textContent = String(state.stats.totalWins);

  const isOn = state.stats.soundEnabled;
  dom.soundIcon.textContent = isOn ? "🔊" : "🔇";
  dom.soundLabel.textContent = isOn ? "Sound: ON" : "Sound: OFF";
  dom.soundToggleBtn.setAttribute("aria-pressed", String(isOn));
}

function updateHudUI() {
  const currentTotalScore = state.runBaseScore + state.levelScore;
  dom.hudLevel.textContent = String(state.level);
  dom.hudTimer.textContent = formatTime(state.timeLeft);
  dom.hudScore.textContent = String(currentTotalScore);
  dom.hudMoves.textContent = String(state.moves);

  if (state.timeLeft <= 10 && state.timeLeft > 0) {
    dom.hudTimerBox.classList.add("timer-warning");
  } else {
    dom.hudTimerBox.classList.remove("timer-warning");
  }
}

function showScreen(screenName) {
  const isHome = screenName === "home";
  dom.homeScreen.hidden = !isHome;
  dom.gameScreen.hidden = isHome;
}

function hideAllModals() {
  dom.pauseModal.hidden = true;
  dom.winModal.hidden = true;
  dom.gameoverModal.hidden = true;
}

/* =========================================================
   TIMER & CLEANUP
   ========================================================= */
function stopTimer() {
  if (state.timerId !== null) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function clearMismatchTimeout() {
  if (state.mismatchTimeoutId !== null) {
    clearTimeout(state.mismatchTimeoutId);
    state.mismatchTimeoutId = null;
  }
}

function startTimer() {
  stopTimer();
  state.timerId = setInterval(() => {
    if (state.isPaused) return;
    state.timeLeft -= 1;
    updateHudUI();

    if (state.timeLeft <= 0) {
      handleGameOver();
    }
  }, 1000);
}

/* =========================================================
   BOARD RENDERING & LAYOUT
   ========================================================= */
function applyGridSizing(totalCards) {
  const { cols, rows } = getGridDimensions(totalCards);
  dom.cardGrid.style.setProperty("--cols", String(cols));
  dom.cardGrid.style.setProperty("--rows", String(rows));

  const dense = rows >= 6 || cols >= 5;
  dom.cardGrid.style.setProperty("--grid-gap", dense ? "8px" : "10px");
  dom.cardGrid.style.setProperty("--card-radius", dense ? "12px" : "16px");
  dom.cardGrid.style.setProperty("--card-q-size", dense ? "1.35rem" : "1.8rem");
  dom.cardGrid.style.setProperty("--card-emoji-size", dense ? "1.7rem" : "2.3rem");
}

function createCardElement(symbol, index) {
  const card = document.createElement("button");
  card.type = "button";
  card.className = "card";
  card.dataset.symbol = symbol;
  card.dataset.index = String(index);
  card.setAttribute("aria-label", "Yopiq karta");

  const inner = document.createElement("div");
  inner.className = "card-inner";

  const front = document.createElement("div");
  front.className = "card-face card-face-front";
  front.textContent = "?";

  const back = document.createElement("div");
  back.className = "card-face card-face-back";
  back.textContent = symbol;

  inner.appendChild(front);
  inner.appendChild(back);
  card.appendChild(inner);

  card.addEventListener("click", () => handleCardClick(card));
  return card;
}

function buildBoard(pairs) {
  const chosenSymbols = shuffleArray(EMOJI_POOL).slice(0, pairs);
  const deck = shuffleArray([...chosenSymbols, ...chosenSymbols]);

  dom.cardGrid.innerHTML = "";
  applyGridSizing(deck.length);

  const fragment = document.createDocumentFragment();
  deck.forEach((symbol, index) => {
    fragment.appendChild(createCardElement(symbol, index));
  });
  dom.cardGrid.appendChild(fragment);
}

/* =========================================================
   GAME FLOW & CARD MECHANICS
   ========================================================= */
function startLevel(level, resetRunScore = false) {
  stopTimer();
  clearMismatchTimeout();
  hideAllModals();

  if (resetRunScore) {
    state.runBaseScore = 0;
  }

  const config = getLevelConfig(level);
  state.level = level;
  state.levelScore = 0;
  state.moves = 0;
  state.matchedPairs = 0;
  state.totalPairs = config.pairs;
  state.timeLeft = config.timeLimit;
  state.isPaused = false;
  state.isBoardLocked = false;
  state.firstCard = null;
  state.secondCard = null;

  state.stats.totalGames += 1;
  if (level > state.stats.highestLevel) {
    state.stats.highestLevel = level;
  }
  saveStats();

  showScreen("game");
  buildBoard(config.pairs);
  updateHudUI();
  startTimer();
}

function handleCardClick(card) {
  if (state.isPaused || state.isBoardLocked) return;
  if (card.classList.contains("flipped") || card.classList.contains("matched")) return;

  SoundEngine.playFlip();
  card.classList.add("flipped");
  card.setAttribute("aria-label", `Ochiq karta: ${card.dataset.symbol}`);

  if (!state.firstCard) {
    state.firstCard = card;
    return;
  }

  state.secondCard = card;
  state.moves += 1;
  state.isBoardLocked = true;
  updateHudUI();

  checkCardMatch();
}

function checkCardMatch() {
  const first = state.firstCard;
  const second = state.secondCard;
  if (!first || !second) return;

  const isMatch = first.dataset.symbol === second.dataset.symbol;

  if (isMatch) {
    first.classList.add("matched");
    second.classList.add("matched");
    first.disabled = true;
    second.disabled = true;

    state.matchedPairs += 1;
    state.levelScore += POINTS_PER_PAIR;
    SoundEngine.playMatch();

    state.firstCard = null;
    state.secondCard = null;
    state.isBoardLocked = false;
    updateHudUI();

    if (state.matchedPairs === state.totalPairs) {
      handleLevelWin();
    }
    return;
  }

  first.classList.add("mismatch");
  second.classList.add("mismatch");
  SoundEngine.playMismatch();

  state.mismatchTimeoutId = setTimeout(() => {
    first.classList.remove("flipped", "mismatch");
    second.classList.remove("flipped", "mismatch");
    first.setAttribute("aria-label", "Yopiq karta");
    second.setAttribute("aria-label", "Yopiq karta");

    state.firstCard = null;
    state.secondCard = null;
    state.isBoardLocked = false;
    state.mismatchTimeoutId = null;
  }, MISMATCH_DELAY_MS);
}

function handleLevelWin() {
  stopTimer();
  state.isBoardLocked = true;
  SoundEngine.playWin();

  const timeBonus = state.timeLeft * TIME_BONUS_MULTIPLIER;
  const moveBonus = Math.max(0, (state.totalPairs * 2 - state.moves) * MOVE_BONUS_MULTIPLIER);
  const finalTotalScore = state.runBaseScore + state.levelScore + timeBonus + moveBonus;

  state.runBaseScore = finalTotalScore;

  state.stats.totalWins += 1;
  if (finalTotalScore > state.stats.bestScore) {
    state.stats.bestScore = finalTotalScore;
  }
  if (state.level + 1 > state.stats.highestLevel) {
    state.stats.highestLevel = state.level + 1;
  }
  saveStats();

  dom.winLevel.textContent = String(state.level);
  dom.winScore.textContent = String(finalTotalScore);
  dom.winMoves.textContent = String(state.moves);
  dom.winTimeLeft.textContent = formatTime(state.timeLeft);
  dom.winModal.hidden = false;
}

function handleGameOver() {
  stopTimer();
  clearMismatchTimeout();
  state.isBoardLocked = true;
  SoundEngine.playGameOver();

  const currentTotalScore = state.runBaseScore + state.levelScore;
  if (currentTotalScore > state.stats.bestScore) {
    state.stats.bestScore = currentTotalScore;
    saveStats();
  }

  dom.gameoverScore.textContent = String(currentTotalScore);
  dom.gameoverPairs.textContent = `${state.matchedPairs} / ${state.totalPairs}`;
  dom.gameoverModal.hidden = false;
}

function pauseGame() {
  if (state.isPaused || !dom.winModal.hidden || !dom.gameoverModal.hidden) return;
  state.isPaused = true;
  stopTimer();
  dom.pauseModal.hidden = false;
}

function resumeGame() {
  if (!state.isPaused) return;
  state.isPaused = false;
  dom.pauseModal.hidden = true;
  startTimer();
}

function goHome() {
  stopTimer();
  clearMismatchTimeout();
  hideAllModals();
  state.isPaused = false;
  state.isBoardLocked = false;
  updateHomeUI();
  showScreen("home");
}

/* =========================================================
   EVENT LISTENERS
   ========================================================= */
function bindEvents() {
  dom.playBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    startLevel(1, true);
  });

  dom.soundToggleBtn.addEventListener("click", () => {
    state.stats.soundEnabled = !state.stats.soundEnabled;
    saveStats();
    updateHomeUI();
    if (state.stats.soundEnabled) {
      SoundEngine.playClick();
    }
  });

  dom.pauseBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    pauseGame();
  });

  dom.restartBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    startLevel(state.level, false);
  });

  dom.homeBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    goHome();
  });

  dom.resumeBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    resumeGame();
  });

  dom.pauseRestartBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    startLevel(state.level, false);
  });

  dom.pauseHomeBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    goHome();
  });

  dom.nextLevelBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    startLevel(state.level + 1, false);
  });

  dom.winHomeBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    goHome();
  });

  dom.tryAgainBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    startLevel(state.level, false);
  });

  dom.gameoverHomeBtn.addEventListener("click", () => {
    SoundEngine.playClick();
    goHome();
  });

  window.addEventListener("resize", () => {
    if (!dom.gameScreen.hidden) {
      applyGridSizing(state.totalPairs * 2);
    }
  });
}

/* =========================================================
   INITIALIZATION
   ========================================================= */
function init() {
  loadStats();
  updateHomeUI();
  bindEvents();
  showScreen("home");
}

init();
