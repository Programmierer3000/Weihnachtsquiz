const fs = require('node:fs');
const path = require('node:path');
const PLAYER_ICONS = [
  '🎅', '🧝', '⛄', '🦌', '🎄', '🎁',
  '🤶', '🛷', '🔔', '🕯️', '⭐', '❄️', '🍪', '🍬',
  '🧦', '🧣', '☃️', '🐧', '🐻‍❄️', '🦊', '🌟', '👼'
];
const IMAGE_EXTENSIONS = new Set(['.avif', '.jpeg', '.jpg', '.png', '.webp']);

const EMPTY_STATE = (categoryOrder = []) => ({
  categoryOrder,
  players: [],
  board: {},
  seriesProgress: {},
  currentTile: null,
  buzzerOpen: false,
  buzzOrder: [],
  buzzedPlayers: [],
  answerVotes: {},
  currentBuzz: null,
  answerRevealed: false,
  snow: 0,
  log: [],
  scoreHistory: [],
  battle: null,
  audio: null,
  tileEffect: null
});

function createGame(questions, initialState) {
  const categoryOrder = questions.map((category) => category.name);
  let state = initialState ? normalizeState(initialState) : EMPTY_STATE(categoryOrder);
  let tileEffectSequence = Number(state.tileEffect?.id) || 0;
  if (state.currentTile) {
    const key = `${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`;
    const series = questions[state.currentTile.categoryIndex]?.questions?.[state.currentTile.levelIndex]?.series;
    if (Array.isArray(series) && !state.seriesProgress[key]) {
      state.seriesProgress[key] = { index: state.board[key] === 'played' ? series.length - 1 : 0, revealed: state.answerRevealed };
    }
  }

  function normalizeState(saved) {
    const previousOrder = Array.isArray(saved.categoryOrder)
      ? saved.categoryOrder
      : ['Battle Royale', 'Bible Trivia', 'Emoji Quiz', 'Song reversed', 'Real oder AI'];
    const remapCategoryIndex = (index) => {
      const categoryName = previousOrder[index];
      const nextIndex = categoryOrder.indexOf(categoryName);
      return nextIndex < 0 ? index : nextIndex;
    };
    const savedState = { ...saved };
    delete savedState.settings;
    delete savedState.teams;
    savedState.categoryOrder = categoryOrder;
    if (previousOrder.join('\0') !== categoryOrder.join('\0')) {
      savedState.board = Object.fromEntries(Object.entries(saved.board || {}).map(([key, value]) => {
        const [categoryIndex, levelIndex] = key.split('-').map(Number);
        return [`${remapCategoryIndex(categoryIndex)}-${levelIndex}`, value];
      }));
      savedState.seriesProgress = Object.fromEntries(Object.entries(saved.seriesProgress || {}).map(([key, value]) => {
        const [categoryIndex, levelIndex] = key.split('-').map(Number);
        return [`${remapCategoryIndex(categoryIndex)}-${levelIndex}`, value];
      }));
      if (saved.currentTile) {
        savedState.currentTile = { ...saved.currentTile, categoryIndex: remapCategoryIndex(saved.currentTile.categoryIndex) };
      }
      if (saved.tileEffect) {
        savedState.tileEffect = { ...saved.tileEffect, categoryIndex: remapCategoryIndex(saved.tileEffect.categoryIndex) };
      }
    }
    return {
      ...EMPTY_STATE(),
      ...savedState,
      players: Array.isArray(saved.players) ? saved.players.map(({ team, ...player }) => player) : [],
      board: savedState.board && typeof savedState.board === 'object' ? savedState.board : {},
      seriesProgress: savedState.seriesProgress && typeof savedState.seriesProgress === 'object' ? savedState.seriesProgress : {},
      buzzOrder: Array.isArray(saved.buzzOrder) ? saved.buzzOrder : [],
      buzzedPlayers: Array.isArray(saved.buzzedPlayers) ? saved.buzzedPlayers : [],
      answerVotes: saved.answerVotes && typeof saved.answerVotes === 'object' ? saved.answerVotes : {},
      scoreHistory: Array.isArray(saved.scoreHistory) ? saved.scoreHistory : []
    };
  }

  function getQuestion(tile = state.currentTile) {
    if (!tile) return null;
    const field = questions[tile.categoryIndex]?.questions?.[tile.levelIndex];
    if (!field) return null;
    if (!Array.isArray(field.series)) return field;
    const index = state.seriesProgress[`${tile.categoryIndex}-${tile.levelIndex}`]?.index || 0;
    const entry = field.series[index];
    if (!entry) throw new Error('Ungültiger Fragenserien-Fortschritt im Spielstand.');
    return Array.isArray(entry)
      ? { type: field.type, question: entry[0], answer: entry[1] }
      : { ...field, ...entry };
  }

  function getSeries(tile = state.currentTile) {
    if (!tile) return null;
    const field = questions[tile.categoryIndex]?.questions?.[tile.levelIndex];
    return Array.isArray(field?.series) ? field.series : null;
  }

  function finishQuestion() {
    const series = getSeries();
    if (series) {
      const progress = state.seriesProgress[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`];
      progress.revealed = true;
      if (progress.index === series.length - 1) markCurrentTilePlayed();
    } else {
      markCurrentTilePlayed();
    }
    state.answerRevealed = true;
    state.buzzerOpen = false;
    state.currentBuzz = null;
    state.buzzOrder = [];
  }

  function snapshot(view = 'screen', playerId = null) {
    const currentQuestion = getQuestion();
    const voteCounts = Object.values(state.answerVotes).reduce((counts, answer) => {
      counts[answer] += 1;
      return counts;
    }, { Real: 0, AI: 0 });
    const publicState = {
      players: state.players.map(({ id, name, score, connected, eliminated, icon }) => ({
        id, name, score, connected, eliminated, icon: PLAYER_ICONS.includes(icon) ? icon : PLAYER_ICONS[0]
      })),
      board: state.board,
      currentTile: state.currentTile,
      series: getSeries() ? {
        number: (state.seriesProgress[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`]?.index || 0) + 1,
        total: getSeries().length
      } : null,
      tileEffect: view === 'screen' ? state.tileEffect : null,
      buzzerOpen: state.buzzerOpen,
      buzzOrder: state.buzzOrder.map((id) => state.players.find((player) => player.id === id)?.name).filter(Boolean),
      playerBuzz: view === 'player' && playerId ? {
        position: state.buzzOrder.indexOf(playerId) + 1,
        hasBuzzed: state.buzzedPlayers.includes(playerId),
        wasFirst: state.buzzedPlayers[0] === playerId,
        isCurrent: state.currentBuzz === playerId
      } : null,
      currentBuzz: state.currentBuzz
        ? state.players.find((player) => player.id === state.currentBuzz)?.name || null
        : null,
      answerRevealed: state.answerRevealed,
      snow: state.snow,
      battle: state.battle ? {
        active: state.battle.active,
        order: state.battle.order.map((id) => state.players.find((player) => player.id === id)?.name).filter(Boolean),
        currentPlayer: state.players.find((player) => player.id === state.battle.currentPlayerId)?.name || null,
        currentPlayerId: view === 'mod' ? state.battle.currentPlayerId : null,
        isMyTurn: view === 'player' && playerId === state.battle.currentPlayerId,
        awaitingReview: Boolean(state.battle.pendingAnswer),
        pendingAnswer: view === 'mod' && state.battle.pendingAnswer ? state.battle.pendingAnswer.text : null,
        timeLeft: state.battle.active && !state.battle.pendingAnswer ? Math.max(0, Math.ceil((state.battle.deadline - Date.now()) / 1000)) : 0,
        answers: state.battle.answers.map(({ playerId: id, text }) => ({
          player: state.players.find((entry) => entry.id === id)?.name || 'Spieler',
          text
        })),
        winner: state.players.find((player) => player.id === state.battle.winnerId)?.name || null
      } : null,
      audio: state.audio,
      answerVotes: view === 'mod' ? Object.entries(state.answerVotes).map(([id, answer]) => ({
        name: state.players.find((player) => player.id === id)?.name || 'Entfernter Spieler',
        answer
      })) : undefined,
      answerSummary: state.answerRevealed && currentQuestion?.type === 'image' ? voteCounts : null,
      playerAnswer: view === 'player' && playerId ? state.answerVotes[playerId] || null : null,
      question: currentQuestion ? {
        type: currentQuestion.type,
        question: currentQuestion.question,
        answer: view === 'mod' || state.answerRevealed ? currentQuestion.answer : null,
        notes: view === 'mod' ? currentQuestion.notes || '' : null,
        media: currentQuestion.media || null,
        mediaReversed: Boolean(currentQuestion.mediaReversed),
        items: view === 'mod' || state.answerRevealed ? currentQuestion.items || null : null
      } : null,
      categories: questions.map((category) => category.name),
      scoreHistory: view === 'mod' ? state.scoreHistory : undefined
    };
    return publicState;
  }

  function addPlayer({ id, name, icon }) {
    const normalizedName = String(name || '').trim().replace(/\s+/g, ' ');
    if (!id || normalizedName.length < 1 || normalizedName.length > 24) {
      return { ok: false, error: 'Name muss 1 bis 24 Zeichen lang sein.' };
    }
    if (icon !== undefined && !PLAYER_ICONS.includes(icon)) {
      return { ok: false, error: 'Bitte wähle ein gültiges Weihnachts-Icon.' };
    }
    const duplicate = state.players.find((player) =>
      player.name.toLocaleLowerCase('de') === normalizedName.toLocaleLowerCase('de') && player.id !== id
    );
    if (duplicate) return { ok: false, error: 'Dieser Name ist bereits vergeben.' };
    const player = state.players.find((entry) => entry.id === id);
    if (player) {
      player.name = normalizedName;
      player.connected = true;
      if (icon !== undefined) player.icon = icon;
      else if (!PLAYER_ICONS.includes(player.icon)) player.icon = PLAYER_ICONS[0];
      return { ok: true, player };
    }
    const newPlayer = {
      id, name: normalizedName, score: 0, connected: true, eliminated: false,
      icon: icon ?? PLAYER_ICONS[0]
    };
    state.players.push(newPlayer);
    return { ok: true, player: newPlayer };
  }

  function setPlayerIcon(id, icon) {
    const player = state.players.find((entry) => entry.id === id);
    if (!player || !player.connected) return { ok: false, error: 'Bitte zuerst dem Spiel beitreten.' };
    if (!PLAYER_ICONS.includes(icon)) return { ok: false, error: 'Bitte wähle ein gültiges Weihnachts-Icon.' };
    player.icon = icon;
    return { ok: true, icon };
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

  function submitAnswer(id, answer) {
    const player = state.players.find((entry) => entry.id === id);
    if (!player || !player.connected || player.eliminated) {
      return { ok: false, error: 'Spieler nicht verfügbar.' };
    }
    if (!state.currentTile || getQuestion()?.type !== 'image' || !state.buzzerOpen || state.answerRevealed) {
      return { ok: false, error: 'Die Antwortauswahl ist gerade gesperrt.' };
    }
    if (!['Real', 'AI'].includes(answer)) {
      return { ok: false, error: 'Bitte wähle Real oder AI.' };
    }
    if (state.answerVotes[id]) return { ok: false, error: 'Du hast bereits abgestimmt.' };
    state.answerVotes[id] = answer;
    return { ok: true, answer };
  }

  function recordScore(player, delta, reason) {
    const previous = player.score;
    player.score += delta;
    state.scoreHistory.push({ playerId: player.id, delta, previous, reason, timestamp: Date.now() });
    state.log.push({ type: 'score', player: player.name, delta, reason });
    return { ok: true };
  }

  function markCurrentTilePlayed() {
    if (!state.currentTile) return;
    const { categoryIndex, levelIndex } = state.currentTile;
    const key = `${categoryIndex}-${levelIndex}`;
    if (state.board[key] === 'played') return;
    state.board[key] = 'played';
    state.tileEffect = { id: ++tileEffectSequence, categoryIndex, levelIndex };
  }

  function finishBattle(winner = null) {
    const battle = state.battle;
    battle.active = false;
    battle.pendingAnswer = null;
    battle.currentPlayerId = null;
    battle.deadline = 0;
    battle.winnerId = winner?.id || null;
    state.answerRevealed = true;
    state.buzzerOpen = false;
    markCurrentTilePlayed();
    if (winner) recordScore(winner, (state.currentTile.levelIndex + 1) * 100, 'Battle Royale');
  }

  function advanceBattle(now = Date.now()) {
    const battle = state.battle;
    battle.pendingAnswer = null;
    const remaining = battle.order
      .map((id) => state.players.find((player) => player.id === id))
      .filter((player) => player && !player.eliminated);
    if (remaining.length <= 1) {
      finishBattle(remaining[0] || null);
      return;
    }
    for (let offset = 1; offset <= battle.order.length; offset += 1) {
      const index = (battle.turnIndex + offset) % battle.order.length;
      const player = state.players.find((entry) => entry.id === battle.order[index]);
      if (player && !player.eliminated) {
        battle.turnIndex = index;
        battle.currentPlayerId = player.id;
        battle.deadline = now + battle.durationSeconds * 1000;
        battle.lastPublishedSecond = battle.durationSeconds;
        return;
      }
    }
    finishBattle();
  }

  function submitBattleAnswer(playerId, answer) {
    const battle = state.battle;
    const player = state.players.find((entry) => entry.id === playerId);
    if (!battle?.active || !player || !player.connected || player.eliminated) {
      return { ok: false, error: 'Es läuft gerade kein Battle-Royale-Zug für dich.' };
    }
    if (battle.currentPlayerId !== playerId) {
      return { ok: false, error: 'Du bist gerade nicht an der Reihe.' };
    }
    if (battle.pendingAnswer) return { ok: false, error: 'Deine Antwort wird bereits geprüft.' };
    if (Date.now() >= battle.deadline) {
      advanceBattleTime(Date.now());
      return { ok: false, error: 'Deine Zeit ist abgelaufen.' };
    }

    const response = typeof answer === 'string' ? answer.trim().replace(/\s+/g, ' ') : '';
    if (!response || response.length > 80) return { ok: false, error: 'Bitte gib eine Antwort mit 1 bis 80 Zeichen ein.' };
    battle.pendingAnswer = { playerId, text: response };
    battle.deadline = 0;
    return { ok: true, pending: true };
  }

  function advanceBattleTime(now = Date.now()) {
    const battle = state.battle;
    if (!battle?.active || battle.pendingAnswer) return false;
    if (now >= battle.deadline) {
      const player = state.players.find((entry) => entry.id === battle.currentPlayerId);
      if (player) {
        player.eliminated = true;
        state.log.push({ type: 'battle-timeout', player: player.name });
      }
      advanceBattle(now);
      return true;
    }
    const seconds = Math.ceil((battle.deadline - now) / 1000);
    if (seconds === battle.lastPublishedSecond) return false;
    battle.lastPublishedSecond = seconds;
    return true;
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
        if (state.battle?.active) return { ok: false, error: 'Beende zuerst die Battle-Royale-Runde.' };
        if (!questions[categoryIndex]?.questions?.[levelIndex]) return { ok: false, error: 'Ungültiges Spielfeld.' };
        const key = `${categoryIndex}-${levelIndex}`;
        if (state.board[key]) return { ok: false, error: 'Dieses Feld wurde bereits gespielt.' };
        if (state.currentTile) {
          const previousKey = `${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`;
          if (state.board[previousKey] === 'active') delete state.board[previousKey];
        }
        if (state.battle) for (const player of state.players) player.eliminated = false;
        stopAudioPlayback();
        state.currentTile = { categoryIndex, levelIndex };
        if (getSeries() && !state.seriesProgress[key]) state.seriesProgress[key] = { index: 0, revealed: false };
        state.buzzerOpen = false;
        state.buzzOrder = [];
        state.buzzedPlayers = [];
        state.answerVotes = {};
        state.currentBuzz = null;
        state.answerRevealed = Boolean(getSeries() && state.seriesProgress[key].revealed);
        state.board[key] = 'active';
        state.battle = null;
        return { ok: true };
    },
    board() {
        if (state.battle?.active) return { ok: false, error: 'Beende zuerst die Battle-Royale-Runde.' };
        if (state.battle) for (const player of state.players) player.eliminated = false;
        stopAudioPlayback();
        if (state.currentTile) {
          const currentKey = `${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`;
          if (state.board[currentKey] === 'active') delete state.board[currentKey];
        }
        state.currentTile = null;
        state.buzzerOpen = false;
        state.buzzOrder = [];
        state.buzzedPlayers = [];
        state.answerVotes = {};
        state.currentBuzz = null;
        state.answerRevealed = false;
        state.battle = null;
        return { ok: true };
    },
    open(payload) {
        if (!state.currentTile) return { ok: false, error: 'Wähle zuerst ein Spielfeld.' };
        if (payload.open && state.answerRevealed) return { ok: false, error: 'Die Antwort wurde bereits aufgedeckt.' };
        if (state.battle?.active) return { ok: false, error: 'Der Buzzer ist während Battle Royale gesperrt.' };
        if (payload.open && getQuestion()?.type === 'image' && !getQuestion()?.media) {
          return { ok: false, error: getQuestion()?.notes || 'Für diese Bildfrage fehlt noch ein Bild.' };
        }
        if (state.currentTile.categoryIndex === 0 && getQuestion()?.type === 'list') {
          return { ok: false, error: 'Starte für diese Frage die Battle-Royale-Runde.' };
        }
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
        if (state.battle?.active) return { ok: false, error: 'Beende zuerst die Battle-Royale-Runde.' };
        if (state.answerRevealed) return { ok: true };
        const question = getQuestion();
        if (question?.type === 'image') {
          if (!question.media) {
            return { ok: false, error: question.notes || 'Für diese Bildfrage fehlt noch ein Bild.' };
          }
          const points = (state.currentTile.levelIndex + 1) * 100;
          const changes = [];
          for (const [playerId, answer] of Object.entries(state.answerVotes)) {
            const player = state.players.find((entry) => entry.id === playerId);
            if (!player || answer !== question.answer) continue;
            changes.push({ playerId, previous: player.score, next: player.score + points });
            player.score += points;
          }
          if (changes.length) {
            state.scoreHistory.push({ changes, reason: 'Real oder AI', timestamp: Date.now() });
            state.log.push({ type: 'vote-score', count: changes.length });
          }
        }
        state.buzzerOpen = false;
        finishQuestion();
        return { ok: true };
    },
    nextQuestion() {
        const series = getSeries();
        if (!series || !state.answerRevealed) return { ok: false, error: 'Decke zuerst die aktuelle Antwort auf.' };
        const progress = state.seriesProgress[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`];
        if (progress.index >= series.length - 1) return { ok: false, error: 'Die Fragenserie ist bereits beendet.' };
        progress.index += 1;
        progress.revealed = false;
        state.answerRevealed = false;
        state.buzzerOpen = false;
        state.buzzOrder = [];
        state.buzzedPlayers = [];
        state.currentBuzz = null;
        state.answerVotes = {};
        return { ok: true };
    },
    battleStart(payload) {
        const question = getQuestion();
        if (state.battle?.active) return { ok: false, error: 'Die Battle-Royale-Runde läuft bereits.' };
        if (state.currentTile?.categoryIndex !== 0 || question?.type !== 'list') {
          return { ok: false, error: 'Wähle zuerst eine Battle-Royale-Aufzählungsfrage.' };
        }
        const order = state.players.filter((player) => player.connected).map((player) => player.id);
        if (order.length < 2) return { ok: false, error: 'Für Battle Royale müssen mindestens zwei Personen verbunden sein.' };
        if (state.board[`${state.currentTile.categoryIndex}-${state.currentTile.levelIndex}`] === 'played') {
          return { ok: false, error: 'Dieses Spielfeld wurde bereits gespielt.' };
        }
        const durationSeconds = Number(payload.durationSeconds);
        if (!Number.isInteger(durationSeconds) || durationSeconds < 5 || durationSeconds > 60) {
          return { ok: false, error: 'Der Timer muss zwischen 5 und 60 Sekunden liegen.' };
        }
        for (const player of state.players) player.eliminated = false;
        state.buzzerOpen = false;
        state.answerRevealed = false;
        state.battle = {
          active: true,
          order,
          turnIndex: 0,
          currentPlayerId: order[0],
          durationSeconds,
          deadline: Date.now() + durationSeconds * 1000,
          lastPublishedSecond: durationSeconds,
          answers: [],
          pendingAnswer: null,
          winnerId: null
        };
        return { ok: true };
    },
    battleJudge(payload) {
        const battle = state.battle;
        if (!battle?.active || !battle.pendingAnswer) return { ok: false, error: 'Es wartet keine Battle-Royale-Antwort auf Bewertung.' };
        if (typeof payload.correct !== 'boolean') return { ok: false, error: 'Bitte richtig oder falsch auswählen.' };
        const { playerId, text } = battle.pendingAnswer;
        const player = state.players.find((entry) => entry.id === playerId);
        if (!player) return { ok: false, error: 'Spieler nicht gefunden.' };
        if (payload.correct) battle.answers.push({ playerId, text });
        else {
          player.eliminated = true;
          state.log.push({ type: 'battle-out', player: player.name, answer: text });
        }
        advanceBattle();
        return { ok: true };
    },
    battleEnd() {
        if (!state.battle?.active) return { ok: false, error: 'Es läuft keine Battle-Royale-Runde.' };
        const remaining = state.battle.order
          .map((id) => state.players.find((player) => player.id === id))
          .filter((player) => player && !player.eliminated);
        finishBattle(remaining.length === 1 ? remaining[0] : null);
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
        state.audio = {
          command,
          media: question.media,
          mediaReversed: Boolean(question.mediaReversed),
          id: Date.now() + Math.random()
        };
        return { ok: true };
    },
    right() {
        const player = state.players.find((entry) => entry.id === state.currentBuzz);
        if (!player) return { ok: false, error: 'Es gibt keinen Buzzer-Gewinner.' };
        const points = (state.currentTile.levelIndex + 1) * 100;
        recordScore(player, points, 'Richtig');
        finishQuestion();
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
        return recordScore(player, delta, 'Manuell');
    },
    undo() {
        const entry = state.scoreHistory.pop();
        if (!entry) return { ok: false, error: 'Keine Punktevergabe zum Rückgängigmachen.' };
        if (entry.changes) {
          for (const change of entry.changes) {
            const player = state.players.find((candidate) => candidate.id === change.playerId);
            if (player) player.score = change.previous;
          }
          state.log.push({ type: 'undo', player: 'Real oder AI' });
          return { ok: true };
        }
        const player = state.players.find((candidate) => candidate.id === entry.playerId);
        if (player) player.score = entry.previous;
        state.log.push({ type: 'undo', player: player?.name || 'Spieler' });
        return { ok: true };
    },
    out(payload) {
        const player = state.players.find((entry) => entry.id === payload.playerId);
        if (!player) return { ok: false, error: 'Spieler nicht gefunden.' };
        player.eliminated = true;
        if (state.battle?.active && state.battle.currentPlayerId === player.id) advanceBattle();
        return { ok: true };
    },
    kick(payload) {
        const before = state.players.length;
        state.players = state.players.filter((entry) => entry.id !== payload.playerId);
        if (state.battle?.active && state.battle.currentPlayerId === payload.playerId) advanceBattle();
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
        state = EMPTY_STATE(categoryOrder);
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
    addPlayer, setPlayerIcon, buzzer, submitAnswer, submitBattleAnswer, advanceBattleTime, disconnectPlayer, dispatch, getQuestionData, snapshot,
    getState: () => structuredClone(state)
  };
}

function loadQuestions(filePath, mediaDirectory = path.join(__dirname, 'public', 'media')) {
  const resolvedPath = path.resolve(filePath);
  const questions = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  const imageCategory = questions.find((category) => category.name === 'Real oder AI');
  if (!imageCategory) return questions;

  const levelPoints = [100, 200, 300, 400, 500];
  const imagePools = {
    real: listImages(path.join(mediaDirectory, 'real')),
    ai: listImages(path.join(mediaDirectory, 'ai'))
  };
  const availableImages = [];
  let nextKind = 'real';
  while (imagePools.real.length || imagePools.ai.length) {
    const kind = imagePools[nextKind].length ? nextKind : nextKind === 'real' ? 'ai' : 'real';
    const image = imagePools[kind].shift();
    availableImages.push({
      kind,
      media: `/media/${kind}/${image.split(path.sep).map(encodeURIComponent).join('/')}`
    });
    nextKind = kind === 'real' ? 'ai' : 'real';
  }

  imageCategory.questions = levelPoints.map((points, index) => {
    const images = availableImages.slice(index * 3, index * 3 + 3);
    if (images.length === 3) {
      return {
        type: 'image',
        series: images.map(({ kind, media }) => ({
          type: 'image',
          question: 'Ist dieses Bild echt oder KI-generiert?',
          answer: kind === 'real' ? 'Real' : 'AI',
          media
        }))
      };
    }

    return {
      type: 'image',
      question: 'Real oder AI?',
      answer: '',
      media: null,
      notes: `Für ${points} Punkte fehlen noch Bilder: Insgesamt werden mindestens 15 Bilder aus public/media/real/ und public/media/ai/ benötigt. Aktuell gefunden: ${availableImages.length}/15.`
    };
  });
  return questions;
}

function listImages(directory, relativeDirectory = '') {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = path.join(relativeDirectory, entry.name);
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) return listImages(absolutePath, relativePath);
    if (!entry.isFile() || !IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) return [];
    return [relativePath];
  }).sort((a, b) => a.localeCompare(b, 'de'));
}

module.exports = { createGame, loadQuestions };
