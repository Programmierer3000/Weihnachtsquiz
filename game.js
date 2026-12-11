const fs = require('node:fs');
const path = require('node:path');

const EMPTY_STATE = () => ({
  players: [],
  board: {},
  currentTile: null,
  buzzerOpen: false,
  buzzOrder: [],
  buzzedPlayers: [],
  currentBuzz: null,
  answerRevealed: false,
  snow: 0,
  log: [],
  scoreHistory: [],
  settings: { teamsEnabled: false },
  teams: [],
  battle: null,
  audio: null
});

function createGame(questions, initialState) {
  let state = initialState ? normalizeState(initialState) : EMPTY_STATE();

  function normalizeState(saved) {
    return {
      ...EMPTY_STATE(),
      ...saved,
      players: Array.isArray(saved.players) ? saved.players : [],
      board: saved.board && typeof saved.board === 'object' ? saved.board : {},
      settings: { teamsEnabled: false, ...(saved.settings || {}) },
      teams: Array.isArray(saved.teams) ? saved.teams : [],
      buzzOrder: Array.isArray(saved.buzzOrder) ? saved.buzzOrder : [],
      buzzedPlayers: Array.isArray(saved.buzzedPlayers) ? saved.buzzedPlayers : [],
      scoreHistory: Array.isArray(saved.scoreHistory) ? saved.scoreHistory : []
    };
  }

  function getQuestion(tile = state.currentTile) {
    if (!tile) return null;
    return questions[tile.categoryIndex]?.questions?.[tile.levelIndex] || null;
  }

  function snapshot(view = 'screen') {
    const currentQuestion = getQuestion();
    const publicState = {
      players: state.players.map(({ id, name, score, connected, eliminated, team }) => ({
        id, name, score, connected, eliminated, team
      })),
      board: state.board,
      currentTile: state.currentTile,
      buzzerOpen: state.buzzerOpen,
      buzzOrder: state.buzzOrder.map((id) => state.players.find((player) => player.id === id)?.name).filter(Boolean),
      currentBuzz: state.currentBuzz
        ? state.players.find((player) => player.id === state.currentBuzz)?.name || null
        : null,
      answerRevealed: state.answerRevealed,
      snow: state.snow,
      settings: state.settings,
      teams: state.teams,
      battle: state.battle,
      audio: state.audio,
      question: currentQuestion ? {
        type: currentQuestion.type,
        question: currentQuestion.question,
        answer: view === 'mod' || state.answerRevealed ? currentQuestion.answer : null,
        notes: view === 'mod' ? currentQuestion.notes || '' : null,
        media: currentQuestion.media || null,
        items: view === 'mod' || state.answerRevealed ? currentQuestion.items || null : null
      } : null,
      categories: questions.map((category) => category.name),
      scoreHistory: view === 'mod' ? state.scoreHistory : undefined
    };
    return publicState;
  }

  function addPlayer({ id, name, team = null }) {
    const normalizedName = String(name || '').trim().replace(/\s+/g, ' ');
    if (!id || normalizedName.length < 1 || normalizedName.length > 24) {
      return { ok: false, error: 'Name muss 1 bis 24 Zeichen lang sein.' };
    }
    const duplicate = state.players.find((player) =>
      player.name.toLocaleLowerCase('de') === normalizedName.toLocaleLowerCase('de') && player.id !== id
    );
    if (duplicate) return { ok: false, error: 'Dieser Name ist bereits vergeben.' };
    const player = state.players.find((entry) => entry.id === id);
    if (player) {
      player.name = normalizedName;
      player.connected = true;
      if (state.settings.teamsEnabled && team) player.team = team;
      return { ok: true, player };
    }
    const newPlayer = { id, name: normalizedName, score: 0, connected: true, eliminated: false, team };
    state.players.push(newPlayer);
    return { ok: true, player: newPlayer };
  }

  function disconnectPlayer(id) {
    const player = state.players.find((entry) => entry.id === id);
    if (player) player.connected = false;
  }

  function buzzer(id) {
    const player = state.players.find((entry) => entry.id === id);
    if (!player || !player.connected || !state.buzzerOpen || player.eliminated || state.buzzedPlayers.includes(id)) {
      return { ok: false };
    }
    state.buzzedPlayers.push(id);
    state.buzzOrder.push(id);
    if (!state.currentBuzz) state.currentBuzz = id;
    return { ok: true, position: state.buzzOrder.length };
  }

  function recordScore(player, delta, reason) {
    const previous = player.score;
    player.score += delta;
    state.scoreHistory.push({ playerId: player.id, delta, previous, reason, timestamp: Date.now() });
    state.log.push({ type: 'score', player: player.name, delta, reason });
  }

  function stopAudioPlayback() {
    if (state.audio && state.audio.command !== 'stop') {
      state.audio = { ...state.audio, command: 'stop', id: Date.now() + Math.random() };
    }
  }

  const actionHandlers = {
    tile(payload) {
        const categoryIndex = Number(payload.categoryIndex);
        const levelIndex = Number(payload.levelIndex);
        if (!questions[categoryIndex]?.questions?.[levelIndex]) return { ok: false, error: 'Ungültiges Spielfeld.' };
        const key = `${categoryIndex}-${levelIndex}`;
        if (state.board[key]) return { ok: false, error: 'Dieses Feld wurde bereits gespielt.' };
        stopAudioPlayback();
        state.currentTile = { categoryIndex, levelIndex };
        state.buzzerOpen = false;
        state.buzzOrder = [];
        state.buzzedPlayers = [];
        state.currentBuzz = null;
        state.answerRevealed = false;
        state.board[key] = 'active';
        state.battle = null;
        return { ok: true };
    },
    board() {
        stopAudioPlayback();
        if (state.currentTile) delete state.board[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`];
        state.currentTile = null;
        state.buzzerOpen = false;
        state.buzzOrder = [];
        state.buzzedPlayers = [];
        state.currentBuzz = null;
        state.answerRevealed = false;
        state.battle = null;
        return { ok: true };
    },
    open(payload) {
        if (!state.currentTile) return { ok: false, error: 'Wähle zuerst ein Spielfeld.' };
        state.buzzerOpen = Boolean(payload.open);
        if (state.buzzerOpen) {
          state.buzzOrder = [];
          state.buzzedPlayers = [];
          state.currentBuzz = null;
        }
        return { ok: true };
    },
    reveal() {
        if (!state.currentTile) return { ok: false, error: 'Keine Frage ausgewählt.' };
        state.answerRevealed = true;
        return { ok: true };
    },
    audio(payload) {
        const question = getQuestion();
        if (question?.type !== 'audio' || !question.media) {
          return { ok: false, error: 'Für diese Frage ist keine Audiodatei hinterlegt.' };
        }
        const command = payload.command;
        if (!['reverse', 'original', 'stop'].includes(command)) {
          return { ok: false, error: 'Ungültiger Audiobefehl.' };
        }
        if (command === 'original' && !state.answerRevealed) {
          return { ok: false, error: 'Das Original kann erst nach der Auflösung abgespielt werden.' };
        }
        state.audio = { command, media: question.media, id: Date.now() + Math.random() };
        return { ok: true };
    },
    right() {
        const player = state.players.find((entry) => entry.id === state.currentBuzz);
        if (!player) return { ok: false, error: 'Es gibt keinen Buzzer-Gewinner.' };
        const points = (state.currentTile.levelIndex + 1) * 100;
        recordScore(player, points, 'Richtig');
        state.board[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`] = 'played';
        state.buzzerOpen = false;
        state.currentBuzz = null;
        state.answerRevealed = true;
        return { ok: true };
    },
    wrong() {
        const player = state.players.find((entry) => entry.id === state.currentBuzz);
        if (!player) return { ok: false, error: 'Es gibt keinen Buzzer-Gewinner.' };
        const points = (state.currentTile.levelIndex + 1) * 100;
        recordScore(player, -points, 'Falsch');
        state.buzzOrder = state.buzzOrder.filter((id) => id !== player.id);
        state.currentBuzz = state.buzzOrder[0] || null;
        if (!state.currentBuzz) state.buzzerOpen = true;
        return { ok: true };
    },
    score(payload) {
        const player = state.players.find((entry) => entry.id === payload.playerId);
        const delta = Number(payload.delta);
        if (!player || !Number.isInteger(delta) || Math.abs(delta) > 10000) {
          return { ok: false, error: 'Ungültige Punkteänderung.' };
        }
        recordScore(player, delta, 'Manuell');
        return { ok: true };
    },
    undo() {
        const entry = state.scoreHistory.pop();
        if (!entry) return { ok: false, error: 'Keine Punktevergabe zum Rückgängigmachen.' };
        const player = state.players.find((candidate) => candidate.id === entry.playerId);
        if (player) player.score = entry.previous;
        state.log.push({ type: 'undo', player: player?.name || 'Spieler' });
        return { ok: true };
    },
    out(payload) {
        const player = state.players.find((entry) => entry.id === payload.playerId);
        if (!player) return { ok: false, error: 'Spieler nicht gefunden.' };
        player.eliminated = true;
        return { ok: true };
    },
    kick(payload) {
        const before = state.players.length;
        state.players = state.players.filter((entry) => entry.id !== payload.playerId);
        return before === state.players.length
          ? { ok: false, error: 'Spieler nicht gefunden.' }
          : { ok: true };
    },
    snow() {
        state.snow += 1;
        return { ok: true };
    },
    newgame() {
        stopAudioPlayback();
        const stoppedAudio = state.audio;
        state = EMPTY_STATE();
        state.audio = stoppedAudio;
        return { ok: true };
    }
  };

  function dispatch(action, payload = {}) {
    const handler = actionHandlers[action];
    if (!handler) return { ok: false, error: 'Unbekannte Aktion.' };
    return handler(payload);
  }

  function getQuestionData(categoryIndex, levelIndex) {
    const question = questions[categoryIndex]?.questions?.[levelIndex];
    return question ? structuredClone(question) : null;
  }

  return {
    addPlayer, buzzer, disconnectPlayer, dispatch, getQuestionData, snapshot,
    getState: () => structuredClone(state)
  };
}

function loadQuestions(filePath) {
  const resolvedPath = path.resolve(filePath);
  return JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
}

module.exports = { createGame, loadQuestions };
