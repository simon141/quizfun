import kaplay from "kaplay";
import "./style.css";

const appRoot = document.getElementById("app");
const canvas = document.getElementById("game");

kaplay({
  global: true,
  root: appRoot,
  canvas,
  background: "#08131d",
  touchToMouse: true,
  debug: false,
  loadingScreen: false,
  font: "Trebuchet MS",
});

const WIN_SCORE = 10;
const QUESTION_BATCH_SIZE = 20;
const QUESTION_BUFFER = 5;
const RESULT_DELAY_SECONDS = 1.35;

const palette = {
  ink: "#10202c",
  panel: "#fff7ea",
  panelMuted: "#e7edf2",
  line: "#173041",
  player1: "#ff8a3d",
  player1Dark: "#bf4e1a",
  player2: "#5fdcff",
  player2Dark: "#1d88a7",
  success: "#2fb673",
  danger: "#d84f4f",
  text: "#10202c",
  softText: "#3f5563",
  lightText: "#fdfdfd",
  divider: "#f1d2a0",
};

const state = {
  started: false,
  loading: false,
  queue: [],
  token: null,
  currentQuestion: null,
  activePlayer: 0,
  scores: [0, 0],
  winner: null,
  lastResult: null,
  error: null,
  turn: 1,
  renderables: [],
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function decodeTrivia(value) {
  return decodeURIComponent(value ?? "");
}

function titleCase(value) {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function shuffle(items) {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function track(obj) {
  state.renderables.push(obj);
  return obj;
}

function addTracked(components) {
  return track(add(components));
}

function clearScene() {
  state.renderables.forEach((obj) => {
    destroy(obj);
  });
  state.renderables = [];
}

function panelForPlayer(playerIndex) {
  if (playerIndex === 0) {
    return {
      playerIndex,
      rotation: 0,
      y: height() / 2,
      accent: palette.player1,
      accentDark: palette.player1Dark,
    };
  }

  return {
    playerIndex,
    rotation: 180,
    y: 0,
    accent: palette.player2,
    accentDark: palette.player2Dark,
  };
}

function addTextBlock(textValue, x, y, options = {}) {
  const {
    size = 24,
    width: wrapWidth,
    align = "center",
    colorValue = palette.text,
    rotation = 0,
    opacityValue = 1,
  } = options;

  return addTracked([
    pos(x, y),
    anchor("center"),
    rotate(rotation),
    opacity(opacityValue),
    color(colorValue),
    text(textValue, {
      size,
      width: wrapWidth,
      align,
      lineSpacing: Math.max(4, Math.round(size * 0.18)),
    }),
  ]);
}

function addButton({
  label,
  x,
  y,
  width: buttonWidth,
  height: buttonHeight,
  rotation = 0,
  fill = palette.panel,
  border = palette.line,
  textColor = palette.text,
  disabled = false,
  onPress,
}) {
  const button = addTracked([
    rect(buttonWidth, buttonHeight, { radius: 22 }),
    pos(x, y),
    anchor("center"),
    area({ cursor: disabled ? "default" : "pointer" }),
    rotate(rotation),
    color(fill),
    outline(4, border),
    opacity(disabled ? 0.6 : 1),
  ]);

  addTextBlock(label, x, y, {
    size: clamp(buttonHeight * 0.23, 16, 24),
    width: buttonWidth - 28,
    colorValue: textColor,
    rotation,
  });

  if (!disabled && typeof onPress === "function") {
    button.onClick(onPress);
  }

  return button;
}

function addPanelBase(y, panelHeight, accent, accentDark, active) {
  const w = width();

  addTracked([
    rect(w, panelHeight),
    pos(0, y),
    color(active ? accent : accentDark),
    opacity(active ? 0.18 : 0.12),
  ]);

  addTracked([
    rect(w - 28, panelHeight - 18, { radius: 32 }),
    pos(w / 2, y + panelHeight / 2),
    anchor("center"),
    color(active ? palette.panel : palette.panelMuted),
    outline(4, active ? accentDark : palette.line),
    opacity(0.98),
  ]);

  addTracked([
    rect(w * 0.32, panelHeight * 0.52, { radius: 999 }),
    pos(w * 0.12, y + panelHeight * 0.2),
    anchor("center"),
    color(active ? accent : accentDark),
    opacity(0.08),
  ]);
}

function addScoreChip(panel, label, value, x, y) {
  const { rotation, accent } = panel;
  const chipWidth = clamp(width() * 0.22, 92, 150);
  const chipHeight = clamp(height() * 0.06, 40, 62);

  addTracked([
    rect(chipWidth, chipHeight, { radius: 999 }),
    pos(x, y),
    anchor("center"),
    rotate(rotation),
    color(accent),
    outline(3, palette.ink),
  ]);

  addTextBlock(`${label} ${value}`, x, y, {
    size: clamp(chipHeight * 0.32, 14, 22),
    colorValue: palette.lightText,
    rotation,
  });
}

function renderBackdrop() {
  const w = width();
  const h = height();
  const half = h / 2;

  addTracked([rect(w, h), pos(0, 0), color("#0d1821")]);
  addTracked([rect(w, half), pos(0, 0), color("#123244"), opacity(0.82)]);
  addTracked([rect(w, half), pos(0, half), color("#4a1e1a"), opacity(0.82)]);

  addTracked([
    rect(w * 0.72, 8, { radius: 999 }),
    pos(w / 2, half),
    anchor("center"),
    color(palette.divider),
    opacity(0.9),
  ]);

  addTracked([
    circle(clamp(Math.min(w, h) * 0.16, 70, 160)),
    pos(w * 0.84, half * 0.28),
    color(palette.player2),
    opacity(0.12),
  ]);

  addTracked([
    circle(clamp(Math.min(w, h) * 0.16, 70, 160)),
    pos(w * 0.16, h * 0.86),
    color(palette.player1),
    opacity(0.11),
  ]);
}

function renderHomePanel(panel) {
  const w = width();
  const h = height() / 2;
  const centerX = w / 2;
  const isTop = panel.playerIndex === 1;

  addPanelBase(panel.y, h, panel.accent, panel.accentDark, true);

  addTextBlock("QUIZ DUEL", centerX, panel.y + h * 0.14, {
    size: clamp(Math.min(w, h) * 0.08, 28, 54),
    rotation: panel.rotation,
  });

  addTextBlock(`PLAYER ${panel.playerIndex + 1}`, centerX, panel.y + h * 0.26, {
    size: clamp(Math.min(w, h) * 0.05, 18, 28),
    colorValue: panel.accentDark,
    rotation: panel.rotation,
  });

  addTextBlock(
    "Answer only on your turn.\nFour choices each round.\nFirst to 10 points wins.",
    centerX,
    panel.y + h * 0.44,
    {
      size: clamp(Math.min(w, h) * 0.043, 16, 24),
      width: Math.min(w * 0.72, 520),
      colorValue: palette.softText,
      rotation: panel.rotation,
    },
  );

  addButton({
    label: isTop ? "START FROM THIS SIDE" : "START MATCH",
    x: centerX,
    y: panel.y + h * 0.72,
    width: Math.min(w * 0.64, 420),
    height: clamp(h * 0.16, 56, 88),
    rotation: panel.rotation,
    fill: panel.accent,
    border: palette.ink,
    textColor: palette.lightText,
    onPress: () => {
      startMatch();
    },
  });
}

function renderWaitingPanel(panel, message, detail) {
  const w = width();
  const h = height() / 2;
  const centerX = w / 2;

  addTextBlock(`PLAYER ${panel.playerIndex + 1}`, centerX, panel.y + h * 0.16, {
    size: clamp(Math.min(w, h) * 0.05, 18, 28),
    colorValue: panel.accentDark,
    rotation: panel.rotation,
  });

  addTextBlock(message, centerX, panel.y + h * 0.36, {
    size: clamp(Math.min(w, h) * 0.075, 26, 50),
    width: Math.min(w * 0.72, 520),
    rotation: panel.rotation,
  });

  addTextBlock(detail, centerX, panel.y + h * 0.56, {
    size: clamp(Math.min(w, h) * 0.042, 16, 24),
    width: Math.min(w * 0.72, 520),
    colorValue: palette.softText,
    rotation: panel.rotation,
  });
}

function renderQuestionPanel(panel) {
  const w = width();
  const panelHeight = height() / 2;
  const centerX = w / 2;
  const question = state.currentQuestion;
  const questionSize = clamp(Math.min(w, panelHeight) * 0.045, 18, 28);
  const metaSize = clamp(Math.min(w, panelHeight) * 0.034, 14, 18);
  const buttonWidth = Math.min(w * 0.4, 320);
  const buttonHeight = clamp(panelHeight * 0.16, 54, 92);
  const columnGap = clamp(w * 0.04, 12, 24);
  const rowGap = clamp(panelHeight * 0.04, 10, 18);
  const rightX = centerX + buttonWidth / 2 + columnGap / 2;
  const leftX = centerX - buttonWidth / 2 - columnGap / 2;
  const secondRowY = panel.y + panelHeight - clamp(panelHeight * 0.05, 12, 24) - buttonHeight / 2;
  const firstRowY = secondRowY - buttonHeight - rowGap;

  addTextBlock("YOUR TURN", centerX, panel.y + panelHeight * 0.12, {
    size: clamp(Math.min(w, panelHeight) * 0.075, 26, 48),
    colorValue: panel.accentDark,
    rotation: panel.rotation,
  });

  addTextBlock(
    `${question.category}  •  ${question.difficulty}`,
    centerX,
    panel.y + panelHeight * 0.24,
    {
      size: metaSize,
      width: Math.min(w * 0.8, 560),
      colorValue: palette.softText,
      rotation: panel.rotation,
    },
  );

  addTextBlock(question.prompt, centerX, panel.y + panelHeight * 0.41, {
    size: questionSize,
    width: Math.min(w * 0.82, 600),
    rotation: panel.rotation,
  });

  question.answers.forEach((answer, index) => {
    const x = index % 2 === 0 ? leftX : rightX;
    const y = index < 2 ? firstRowY : secondRowY;

    addButton({
      label: answer.text,
      x,
      y,
      width: buttonWidth,
      height: buttonHeight,
      rotation: panel.rotation,
      fill: index % 2 === 0 ? "#fffdf6" : "#fff6f0",
      border: panel.accentDark,
      disabled: Boolean(state.lastResult),
      onPress: () => {
        handleAnswer(index);
      },
    });
  });
}

function renderGameplayPanel(panel) {
  const panelHeight = height() / 2;
  const centerX = width() / 2;
  const playerScore = state.scores[panel.playerIndex];
  const opponentScore = state.scores[1 - panel.playerIndex];
  const isActivePanel = state.activePlayer === panel.playerIndex;
  const waitingText = state.loading
    ? "Pulling questions from Open Trivia DB."
    : `Player ${state.activePlayer + 1} is answering now.`;

  addPanelBase(panel.y, panelHeight, panel.accent, panel.accentDark, isActivePanel);

  addScoreChip(panel, "YOU", playerScore, width() * 0.22, panel.y + panelHeight * 0.14);
  addScoreChip(panel, "RIVAL", opponentScore, width() * 0.78, panel.y + panelHeight * 0.14);

  if (state.error) {
    renderWaitingPanel(panel, "CONNECTION ISSUE", state.error);

    addButton({
      label: "RETRY",
      x: centerX,
      y: panel.y + panelHeight * 0.76,
      width: Math.min(width() * 0.42, 260),
      height: clamp(panelHeight * 0.15, 54, 84),
      rotation: panel.rotation,
      fill: panel.accent,
      border: palette.ink,
      textColor: palette.lightText,
      onPress: () => {
        fetchQuestions(true);
      },
    });
    return;
  }

  if (!state.currentQuestion) {
    renderWaitingPanel(panel, "GET READY", "The next trivia card is loading.");
    return;
  }

  if (state.lastResult) {
    const success = state.lastResult.correct;
    const resultLine =
      state.lastResult.player === panel.playerIndex
        ? success
          ? "NICE SHOT"
          : "NOT THIS ONE"
        : success
          ? `PLAYER ${state.lastResult.player + 1} SCORED`
          : `PLAYER ${state.lastResult.player + 1} MISSED`;
    const detail =
      state.lastResult.player === panel.playerIndex
        ? success
          ? "That answer was correct."
          : `Correct answer: ${state.lastResult.correctAnswer}`
        : success
          ? "Your turn is next."
          : `Correct answer: ${state.lastResult.correctAnswer}`;

    renderWaitingPanel(panel, resultLine, detail);
    return;
  }

  if (isActivePanel) {
    renderQuestionPanel(panel);
    return;
  }

  renderWaitingPanel(panel, "WAIT", waitingText);
}

function renderVictoryPanel(panel) {
  const w = width();
  const panelHeight = height() / 2;
  const centerX = w / 2;
  const isWinner = state.winner === panel.playerIndex;

  addPanelBase(panel.y, panelHeight, panel.accent, panel.accentDark, isWinner);
  addScoreChip(panel, "YOU", state.scores[panel.playerIndex], w * 0.22, panel.y + panelHeight * 0.14);
  addScoreChip(panel, "RIVAL", state.scores[1 - panel.playerIndex], w * 0.78, panel.y + panelHeight * 0.14);

  addTextBlock(isWinner ? "YOU WIN" : "ROUND LOST", centerX, panel.y + panelHeight * 0.33, {
    size: clamp(Math.min(w, panelHeight) * 0.09, 32, 58),
    colorValue: isWinner ? palette.success : palette.softText,
    rotation: panel.rotation,
  });

  addTextBlock(
    isWinner
      ? `First to ${WIN_SCORE}. Claim secured.`
      : `Player ${state.winner + 1} reached ${WIN_SCORE} first.`,
    centerX,
    panel.y + panelHeight * 0.5,
    {
      size: clamp(Math.min(w, panelHeight) * 0.042, 16, 24),
      width: Math.min(w * 0.7, 520),
      colorValue: palette.softText,
      rotation: panel.rotation,
    },
  );

  addButton({
    label: "PLAY AGAIN",
    x: centerX,
    y: panel.y + panelHeight * 0.75,
    width: Math.min(w * 0.52, 340),
    height: clamp(panelHeight * 0.16, 56, 88),
    rotation: panel.rotation,
    fill: panel.accent,
    border: palette.ink,
    textColor: palette.lightText,
    onPress: () => {
      resetMatch();
    },
  });
}

function renderCenterBadge() {
  const centerX = width() / 2;
  const centerY = height() / 2;
  const badgeWidth = Math.min(width() * 0.5, 320);
  const badgeHeight = clamp(height() * 0.07, 42, 58);

  addTracked([
    rect(badgeWidth, badgeHeight, { radius: 999 }),
    pos(centerX, centerY),
    anchor("center"),
    color("#fff3d5"),
    outline(4, palette.ink),
  ]);

  addTextBlock(
    `${state.scores[0]}  :  ${state.scores[1]}   ROUND ${state.turn}`,
    centerX,
    centerY,
    {
      size: clamp(badgeHeight * 0.34, 14, 22),
      colorValue: palette.ink,
    },
  );
}

function render() {
  clearScene();
  renderBackdrop();
  renderCenterBadge();

  if (!state.started) {
    renderHomePanel(panelForPlayer(1));
    renderHomePanel(panelForPlayer(0));
    return;
  }

  if (state.winner !== null) {
    renderVictoryPanel(panelForPlayer(1));
    renderVictoryPanel(panelForPlayer(0));
    return;
  }

  renderGameplayPanel(panelForPlayer(1));
  renderGameplayPanel(panelForPlayer(0));
}

function normalizeQuestion(rawQuestion) {
  const answers = shuffle([
    {
      text: decodeTrivia(rawQuestion.correct_answer),
      isCorrect: true,
    },
    ...rawQuestion.incorrect_answers.map((answer) => ({
      text: decodeTrivia(answer),
      isCorrect: false,
    })),
  ]);

  return {
    category: decodeTrivia(rawQuestion.category),
    difficulty: titleCase(decodeTrivia(rawQuestion.difficulty)),
    prompt: decodeTrivia(rawQuestion.question),
    answers,
  };
}

async function fetchToken() {
  const response = await fetch("https://opentdb.com/api_token.php?command=request");
  if (!response.ok) {
    throw new Error("Could not create trivia session.");
  }

  const data = await response.json();
  if (data.response_code !== 0 || !data.token) {
    throw new Error("Trivia session failed.");
  }

  state.token = data.token;
}

async function resetToken() {
  if (!state.token) {
    await fetchToken();
    return;
  }

  const response = await fetch(`https://opentdb.com/api_token.php?command=reset&token=${state.token}`);
  if (!response.ok) {
    throw new Error("Could not refresh trivia session.");
  }

  const data = await response.json();
  if (data.response_code !== 0) {
    throw new Error("Trivia session refresh failed.");
  }
}

async function fetchQuestions(force = false) {
  if (state.loading) {
    return;
  }

  if (!force && state.queue.length >= QUESTION_BUFFER) {
    return;
  }

  state.loading = true;
  state.error = null;
  render();

  try {
    if (!state.token) {
      await fetchToken();
    }

    const query = new URLSearchParams({
      amount: String(QUESTION_BATCH_SIZE),
      type: "multiple",
      encode: "url3986",
    });

    if (state.token) {
      query.set("token", state.token);
    }

    const response = await fetch(`https://opentdb.com/api.php?${query.toString()}`);
    if (!response.ok) {
      throw new Error("Trivia API request failed.");
    }

    const data = await response.json();

    if (data.response_code === 4) {
      await resetToken();
      state.loading = false;
      await fetchQuestions(true);
      return;
    }

    if (data.response_code === 5) {
      state.loading = false;
      state.error = "The trivia service asked for a short pause. Retrying now.";
      render();
      wait(5.2, () => {
        fetchQuestions(true);
      });
      return;
    }

    if (data.response_code !== 0 || !Array.isArray(data.results)) {
      throw new Error("Trivia API returned an unexpected payload.");
    }

    state.queue.push(...data.results.map(normalizeQuestion));
    state.error = null;

    if (state.started && !state.currentQuestion && state.winner === null && !state.lastResult) {
      advanceQuestion();
      return;
    }
  } catch (error) {
    state.error = "Could not load quiz questions. Check the connection and retry.";
  } finally {
    state.loading = false;
    render();
  }
}

function advanceQuestion() {
  if (state.winner !== null) {
    return;
  }

  state.lastResult = null;
  state.currentQuestion = state.queue.shift() ?? null;

  if (!state.currentQuestion) {
    fetchQuestions(true);
    render();
    return;
  }

  if (state.queue.length < QUESTION_BUFFER) {
    fetchQuestions();
  }

  render();
}

function handleAnswer(answerIndex) {
  if (!state.currentQuestion || state.lastResult || state.winner !== null) {
    return;
  }

  const answeringPlayer = state.activePlayer;
  const answer = state.currentQuestion.answers[answerIndex];
  const correctAnswer = state.currentQuestion.answers.find((item) => item.isCorrect);

  if (!answer || !correctAnswer) {
    return;
  }

  const correct = answer.isCorrect;

  if (correct) {
    state.scores[answeringPlayer] += 1;
  }

  state.lastResult = {
    player: answeringPlayer,
    correct,
    correctAnswer: correctAnswer.text,
  };

  if (state.scores[answeringPlayer] >= WIN_SCORE) {
    state.winner = answeringPlayer;
    render();
    return;
  }

  render();

  wait(RESULT_DELAY_SECONDS, () => {
    state.turn += 1;
    state.activePlayer = answeringPlayer === 0 ? 1 : 0;
    state.currentQuestion = null;
    advanceQuestion();
  });
}

async function enterImmersiveMode() {
  try {
    if (document.fullscreenElement == null && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Ignore fullscreen failures and continue the match.
  }

  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock("portrait");
    }
  } catch {
    // Orientation lock is optional in Chrome and unsupported in some environments.
  }
}

function resetMatch() {
  state.started = true;
  state.currentQuestion = null;
  state.activePlayer = 0;
  state.scores = [0, 0];
  state.winner = null;
  state.lastResult = null;
  state.error = null;
  state.turn = 1;

  if (state.queue.length > 0) {
    advanceQuestion();
    return;
  }

  render();
  fetchQuestions(true);
}

async function startMatch() {
  await enterImmersiveMode();
  resetMatch();
}

onResize(() => {
  render();
});

onKeyPress("r", () => {
  if (state.started) {
    resetMatch();
  }
});

["1", "2", "3", "4"].forEach((key, index) => {
  onKeyPress(key, () => {
    handleAnswer(index);
  });
});

render();
