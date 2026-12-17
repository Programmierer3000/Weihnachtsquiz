(() => {
  const socket = io();
  const byId = (id) => document.getElementById(id);
  let lastSnow = 0;
  let audioContext = null;
  let audioSource = null;
  let lastAudioCommand = null;
  let pendingAudioCommand = null;
  let audioResumePromise = null;
  let audioBlockedTimer = null;
  const scoreValues = new Map();
  const scoreAnimations = new Map();
  let scoreSignature = null;
  const tileEffectDuration = 2200;
  const snowballFlightDuration = 650;
  let latestState = null;
  let hasInitialState = false;
  let lastTileEffectId = null;
  let activeTileEffect = null;
  let tileEffectTimers = [];
  socket.on('state', render);
  loadJoinQr();
  document.addEventListener('pointerdown', (event) => {
    if (event.isTrusted) resumeFromGesture();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.isTrusted) resumeFromGesture();
  }, true);
  document.addEventListener('visibilitychange', tryResumeAudio);
  window.addEventListener('pageshow', tryResumeAudio);
  tryResumeAudio();

  function resumeFromGesture() {
    resumeAudio(true).then(() => {
      updateAudioEnabled();
      runPendingAudioCommand();
    }).catch(showAudioError);
  }

  function tryResumeAudio() {
    resumeAudio().then(() => {
      updateAudioEnabled();
      runPendingAudioCommand();
    }).catch((error) => {
      showAudioError(error);
    });
  }

  function resumeAudio(fromGesture = false) {
    if (audioContext?.state === 'running') return Promise.resolve();
    if (audioResumePromise && !fromGesture) return audioResumePromise;
    audioContext = audioContext || new AudioContext();
    audioContext.onstatechange = () => {
      if (audioContext.state === 'running') {
        updateAudioEnabled();
        runPendingAudioCommand();
      } else if (audioContext.state === 'suspended' || audioContext.state === 'interrupted') {
        scheduleAudioBlockedMessage();
      }
    };
    scheduleAudioBlockedMessage();
    const resumePromise = audioContext.resume().then(() => {
      if (audioContext.state !== 'running') throw new Error('Der Browser hat die Tonfreigabe nicht erteilt.');
    }).finally(() => {
      if (audioResumePromise === resumePromise) audioResumePromise = null;
    });
    audioResumePromise = resumePromise;
    return audioResumePromise;
  }

  function scheduleAudioBlockedMessage() {
    if (audioBlockedTimer !== null) return;
    audioBlockedTimer = window.setTimeout(() => {
      audioBlockedTimer = null;
      if (audioContext && audioContext.state !== 'running') {
        byId('audio-message').textContent = 'Audio blockiert oder pausiert. Autoplay mit Ton im Browser für diese Seite erlauben.';
      }
    }, 1500);
  }

  function updateAudioEnabled() {
    if (!audioContext || audioContext.state !== 'running') return;
    if (audioBlockedTimer !== null) {
      window.clearTimeout(audioBlockedTimer);
      audioBlockedTimer = null;
    }
    byId('audio-message').textContent = 'Beamer-Audio bereit.';
  }

  function runPendingAudioCommand() {
    if (!pendingAudioCommand) return;
    const command = pendingAudioCommand;
    pendingAudioCommand = null;
    runAudioCommand(command);
  }

  function render(state) {
    latestState = state;
    let launchSnowball = false;
    if (!hasInitialState) {
      hasInitialState = true;
      lastTileEffectId = state.tileEffect?.id ?? null;
      if (isCurrentTilePlayed(state)) {
        const { categoryIndex, levelIndex } = state.currentTile;
        activeTileEffect = {
          id: state.tileEffect?.id ?? `restored-${categoryIndex}-${levelIndex}`,
          categoryIndex,
          levelIndex,
          phase: 'settled'
        };
        scheduleTileEffectEnd(activeTileEffect.id, tileEffectDuration);
      }
    } else if (state.tileEffect?.id != null && state.tileEffect.id !== lastTileEffectId) {
      lastTileEffectId = state.tileEffect.id;
      clearTileEffectTimers();
      byId('snowball-layer').replaceChildren();
      activeTileEffect = { ...state.tileEffect, phase: 'flight' };
      launchSnowball = true;
    }

    const scoreboard = byId('scoreboard');
    const scoreEntries = state.players.map((player) => ({
      key: `player:${player.id}`, score: player.score, label: `${player.icon} ${player.name}`, players: ''
    }));
    const sortedScores = scoreEntries.slice().sort((a, b) => b.score - a.score);
    const nextSignature = JSON.stringify(sortedScores);
    if (nextSignature !== scoreSignature) {
      scoreSignature = nextSignature;
      scoreboard.style.setProperty('--entry-count', Math.max(sortedScores.length, 1));
      scoreboard.innerHTML = sortedScores.length ? sortedScores.map((entry, index) => {
        const rank = sortedScores.findIndex((candidate) => candidate.score === entry.score) + 1;
        const medal = rank <= 3 ? ` rank-${rank}` : '';
        return `<div class="score-card${medal}" data-score-key="${QuizUI.escapeHtml(entry.key)}"><span class="score-rank" aria-label="Platz ${rank}">${rank}</span><span class="score-name">${QuizUI.escapeHtml(entry.label)}${entry.players ? `<small>${QuizUI.escapeHtml(entry.players)}</small>` : ''}</span><strong>${QuizUI.formatPoints(entry.score)}</strong></div>`;
      }).join('') : '<p class="score-empty">Noch keine Spieler dabei.<br>Jetzt QR-Code scannen!</p>';
      for (const entry of sortedScores) {
        const previous = scoreValues.get(entry.key);
        if (previous !== undefined && previous !== entry.score) animateScore(entry.key, previous, entry.score);
        scoreValues.set(entry.key, entry.score);
      }
    }
    if (state.snow > lastSnow) makeSnow(state.snow - lastSnow);
    lastSnow = state.snow;
    const showBoard = !state.currentTile || Boolean(activeTileEffect);
    byId('board').hidden = !showBoard;
    byId('question-view').hidden = showBoard;
    if (showBoard) {
      renderBoard(state, activeTileEffect);
    } else {
      renderQuestion(state);
    }
    if (launchSnowball) animateSnowball(activeTileEffect);
    if (state.audio && state.audio.id !== lastAudioCommand) {
      lastAudioCommand = state.audio.id;
      if (state.audio.command !== 'stop' && (!audioContext || audioContext.state !== 'running')) {
        pendingAudioCommand = state.audio;
        byId('audio-message').textContent = 'Song startet …';
        tryResumeAudio();
      } else {
        pendingAudioCommand = null;
        runAudioCommand(state.audio);
      }
    }
  }

  function renderQuestion(state) {
    if (!state.currentTile) return;
    const { categoryIndex, levelIndex } = state.currentTile;
    byId('question-category').textContent = `${state.categories[categoryIndex]} · ${([100, 200, 300, 400, 500][levelIndex])} Punkte${state.series ? ` · Frage ${state.series.number}/${state.series.total}` : ''}`;
    byId('question-prompt').textContent = state.question?.question || '';
    byId('question-answer').hidden = !state.answerRevealed;
    byId('question-answer').textContent = state.answerRevealed ? state.question?.answer || '' : '';
    byId('vote-summary').hidden = !state.answerSummary;
    byId('vote-summary').textContent = state.answerSummary
      ? `Abstimmung · Real: ${state.answerSummary.Real} · AI: ${state.answerSummary.AI}`
      : '';
    renderBattle(state);
    byId('buzz-winner').hidden = !state.currentBuzz;
    byId('buzz-winner').textContent = state.currentBuzz ? `✦ ${state.currentBuzz} buzzert zuerst! ✦` : '';
    const media = byId('media-view');
    media.replaceChildren();
    if (state.question?.media && state.question.type === 'image') {
      const image = document.createElement('img');
      image.src = state.question.media;
      image.alt = 'Fragebild';
      image.className = 'question-image';
      media.append(image);
    }
  }

  function isCurrentTilePlayed(state) {
    if (!state.currentTile || !state.answerRevealed) return false;
    const { categoryIndex, levelIndex } = state.currentTile;
    return state.board[`${categoryIndex}-${levelIndex}`] === 'played';
  }

  function clearTileEffectTimers() {
    for (const timer of tileEffectTimers) window.clearTimeout(timer);
    tileEffectTimers = [];
  }

  function scheduleTileEffectEnd(effectId, delay) {
    tileEffectTimers.push(window.setTimeout(() => {
      if (activeTileEffect?.id !== effectId) return;
      activeTileEffect = null;
      if (latestState) render(latestState);
    }, delay));
  }

  function animateSnowball(effect) {
    const key = `${effect.categoryIndex}-${effect.levelIndex}`;
    const target = byId('board').querySelector(`[data-tile-key="${key}"]`);
    if (!target) {
      activeTileEffect.phase = 'impact';
      renderBoard(latestState, activeTileEffect);
      scheduleTileEffectEnd(effect.id, tileEffectDuration);
      return;
    }

    const targetRect = target.getBoundingClientRect();
    const sourceRect = byId('scoreboard').getBoundingClientRect();
    const stageRect = byId('stage').getBoundingClientRect();
    const sourceX = sourceRect.width ? sourceRect.left + sourceRect.width / 2 : stageRect.left + stageRect.width / 2;
    const sourceY = sourceRect.height ? sourceRect.top + sourceRect.height / 2 : stageRect.top + stageRect.height * .18;
    const targetX = targetRect.left + targetRect.width / 2;
    const targetY = targetRect.top + targetRect.height / 2;
    const snowball = document.createElement('span');
    snowball.className = 'snowball-projectile';
    snowball.textContent = '❄';
    snowball.style.left = `${sourceX}px`;
    snowball.style.top = `${sourceY}px`;
    snowball.style.setProperty('--travel-x', `${targetX - sourceX}px`);
    snowball.style.setProperty('--travel-y', `${targetY - sourceY}px`);
    byId('snowball-layer').append(snowball);
    window.setTimeout(() => snowball.remove(), snowballFlightDuration + 80);

    tileEffectTimers.push(window.setTimeout(() => {
      if (activeTileEffect?.id !== effect.id) return;
      activeTileEffect.phase = 'impact';
      render(latestState);
      makeSnowImpact(targetX, targetY);
    }, snowballFlightDuration));
    scheduleTileEffectEnd(effect.id, tileEffectDuration);
  }

  async function loadJoinQr() {
    const message = byId('join-qr-message');
    try {
      const response = await fetch('/api/join-qr');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (typeof result.qrCode !== 'string' || typeof result.joinUrl !== 'string') {
        throw new Error('Ungültige QR-Code-Antwort vom Server.');
      }
      const image = byId('join-qr-image');
      image.src = result.qrCode;
      image.hidden = false;
      message.textContent = 'Mit Handy scannen';
      const link = byId('join-url');
      link.href = result.joinUrl;
      link.textContent = new URL(result.joinUrl).host;
      link.hidden = false;
    } catch (error) {
      message.textContent = 'QR-Code konnte nicht geladen werden.';
      console.error('Beitritts-QR-Code konnte nicht geladen werden:', error);
    }
  }

  function renderBattle(state) {
    const display = byId('battle-display');
    display.hidden = !state.battle;
    if (!state.battle) return;
    const battle = state.battle;
    byId('battle-turn').textContent = battle.active
      ? battle.awaitingReview ? `${battle.currentPlayer}: Antwort wird geprüft` : `${battle.currentPlayer} ist am Zug · ${battle.timeLeft} Sekunden`
      : 'Battle Royale beendet';
    byId('battle-time').textContent = battle.active
      ? `Reihenfolge: ${battle.order.join(' → ')}`
      : '';
    byId('battle-winner').textContent = battle.winner
      ? `Gewonnen: ${battle.winner}`
      : battle.active ? '' : 'Keine Person hat gewonnen.';
    const answers = byId('battle-answers');
    answers.replaceChildren(...battle.answers.map((answer) => {
      const item = document.createElement('li');
      item.textContent = `${answer.player}: ${answer.text}`;
      return item;
    }));
  }

  function runAudioCommand(command) {
    playAudioCommand(command).catch((error) => {
      if (command.id === lastAudioCommand) showAudioError(error);
    });
  }

  async function playAudioCommand(command) {
    if (audioSource) {
      audioSource.stop();
      audioSource = null;
    }
    if (command.command === 'stop') {
      byId('audio-message').textContent = audioContext?.state === 'running' ? 'Wiedergabe gestoppt.' : '';
      return;
    }
    if (!audioContext || audioContext.state !== 'running') {
      pendingAudioCommand = command;
      tryResumeAudio();
      return;
    }
    byId('audio-message').textContent = 'Audiodatei wird geladen …';
    const response = await fetch(command.media);
    if (!response.ok) throw new Error(`Audiodatei konnte nicht geladen werden: ${response.status}`);
    const buffer = await audioContext.decodeAudioData(await response.arrayBuffer());
    if (command.id !== lastAudioCommand) return;
    if (audioContext.state !== 'running') {
      pendingAudioCommand = command;
      tryResumeAudio();
      return;
    }
    const reverseBuffer = (command.command === 'reverse') !== command.mediaReversed;
    if (reverseBuffer) {
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        buffer.getChannelData(channel).reverse();
      }
    }
    const source = audioContext.createBufferSource();
    audioSource = source;
    source.buffer = buffer;
    source.connect(audioContext.destination);
    source.onended = () => {
      if (audioSource === source) {
        audioSource = null;
        byId('audio-message').textContent = 'Wiedergabe beendet.';
      }
    };
    source.start();
    byId('audio-message').textContent = command.command === 'reverse' ? 'Rückwärtswiedergabe läuft.' : 'Originalwiedergabe läuft.';
  }

  function showAudioError(error) {
    byId('audio-message').textContent = `Audiofehler: ${error.message}`;
  }

  function animateScore(scoreKey, from, to) {
    const card = Array.from(byId('scoreboard').querySelectorAll('[data-score-key]'))
      .find((candidate) => candidate.dataset.scoreKey === scoreKey);
    const element = card?.querySelector('strong');
    if (!element) return;
    const previousFrame = scoreAnimations.get(scoreKey);
    if (previousFrame) cancelAnimationFrame(previousFrame);
    const started = performance.now();
    const duration = 550;
    function frame(now) {
      if (!element.isConnected) return;
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      element.textContent = QuizUI.formatPoints(Math.round(from + (to - from) * eased));
      if (progress < 1) scoreAnimations.set(scoreKey, requestAnimationFrame(frame));
      else scoreAnimations.delete(scoreKey);
    }
    scoreAnimations.set(scoreKey, requestAnimationFrame(frame));
  }

  function renderBoard(state, effect = null) {
    const board = byId('board');
    const targetKey = effect ? `${effect.categoryIndex}-${effect.levelIndex}` : null;
    const markup = state.categories.map((category, column) => {
      const tiles = [100, 200, 300, 400, 500].map((points, row) => {
        const key = `${column}-${row}`;
        const isPlayed = state.board[key] === 'played' && !(key === targetKey && effect.phase === 'flight');
        const impacted = key === targetKey && effect.phase === 'impact';
        return `<div class="tile ${isPlayed ? 'played' : ''}${impacted ? ' tile-impact' : ''}" data-tile-key="${key}">${isPlayed ? '' : points}</div>`;
      }).join('');
      return `<section class="category"><h2>${QuizUI.escapeHtml(category)}</h2>${tiles}</section>`;
    }).join('');
    if (board.innerHTML !== markup) board.innerHTML = markup;
  }

  function makeSnowImpact(x, y) {
    const layer = byId('snowball-layer');
    const flakes = 8;
    for (let index = 0; index < flakes; index += 1) {
      const angle = (Math.PI * 2 * index) / flakes;
      const distance = 28 + Math.random() * 32;
      const flake = document.createElement('span');
      flake.className = 'snow-impact-flake';
      flake.textContent = index % 2 ? '✦' : '❄';
      flake.style.left = `${x}px`;
      flake.style.top = `${y}px`;
      flake.style.setProperty('--burst-x', `${Math.cos(angle) * distance}px`);
      flake.style.setProperty('--burst-y', `${Math.sin(angle) * distance}px`);
      layer.append(flake);
      window.setTimeout(() => flake.remove(), 750);
    }
  }

  function makeSnow(count) {
    const layer = byId('snow-layer');
    const amount = Math.min(count * 18, 60);
    for (let index = 0; index < amount; index += 1) {
      const flake = document.createElement('span');
      flake.className = 'snowflake';
      flake.textContent = Math.random() > .5 ? '❄' : '✦';
      flake.style.left = `${Math.random() * 100}%`;
      flake.style.fontSize = `${8 + Math.random() * 15}px`;
      flake.style.setProperty('--drift', `${Math.random() * 140 - 70}px`);
      flake.style.animationDuration = `${2.5 + Math.random() * 2.5}s`;
      layer.append(flake);
      window.setTimeout(() => flake.remove(), 5200);
    }
  }
})();
