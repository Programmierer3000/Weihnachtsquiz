(() => {
  const socket = io();
  const byId = (id) => document.getElementById(id);
  let lastSnow = 0;
  let audioContext = null;
  let audioSource = null;
  let lastAudioCommand = null;
  let pendingAudioCommand = null;
  const scoreValues = new Map();
  const scoreAnimations = new Map();
  socket.on('state', render);
  byId('enable-audio').addEventListener('click', async () => {
    try {
      audioContext = audioContext || new AudioContext();
      await audioContext.resume();
      byId('enable-audio').textContent = 'Ton aktiviert';
      byId('enable-audio').disabled = true;
      if (pendingAudioCommand) {
        playAudioCommand(pendingAudioCommand).catch(showAudioError);
        pendingAudioCommand = null;
      }
    } catch (error) {
      showAudioError(error);
    }
  });

  function render(state) {
    const scoreboard = byId('scoreboard');
    scoreboard.innerHTML = state.players.slice().sort((a, b) => b.score - a.score)
      .map((player) => `<div class="score-card" data-player="${QuizUI.escapeHtml(player.id)}"><strong>${QuizUI.formatPoints(scoreValues.get(player.id) ?? player.score)}</strong><span>${QuizUI.escapeHtml(player.name)}</span></div>`).join('');
    for (const player of state.players) {
      const previous = scoreValues.get(player.id);
      if (previous !== undefined && previous !== player.score) animateScore(player.id, previous, player.score);
      scoreValues.set(player.id, player.score);
    }
    if (state.snow > lastSnow) makeSnow(state.snow - lastSnow);
    lastSnow = state.snow;
    const active = Boolean(state.currentTile);
    byId('board').hidden = active;
    byId('question-view').hidden = !active;
    if (!active) {
      renderBoard(state);
      return;
    }
    const { categoryIndex, levelIndex } = state.currentTile;
    byId('question-category').textContent = `${state.categories[categoryIndex]} · ${([100, 200, 300, 400, 500][levelIndex])} Punkte`;
    byId('question-prompt').textContent = state.question?.question || '';
    byId('enable-audio').hidden = state.question?.type !== 'audio' || !state.question.media;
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
    if (state.audio && state.audio.id !== lastAudioCommand) {
      lastAudioCommand = state.audio.id;
      if (!audioContext || audioContext.state !== 'running') pendingAudioCommand = state.audio;
      else playAudioCommand(state.audio).catch(showAudioError);
    }
  }

  function renderBattle(state) {
    const display = byId('battle-display');
    display.hidden = !state.battle;
    if (!state.battle) return;
    const battle = state.battle;
    byId('battle-turn').textContent = battle.active
      ? `${battle.currentPlayer} ist am Zug · ${battle.timeLeft} Sekunden`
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

  async function playAudioCommand(command) {
    if (!audioContext || audioContext.state !== 'running') {
      pendingAudioCommand = command;
      return;
    }
    if (audioSource) {
      audioSource.stop();
      audioSource = null;
    }
    if (command.command === 'stop') return;
    const response = await fetch(command.media);
    if (!response.ok) throw new Error(`Audiodatei konnte nicht geladen werden: ${response.status}`);
    const buffer = await audioContext.decodeAudioData(await response.arrayBuffer());
    if (command.id !== lastAudioCommand) return;
    if (command.command === 'reverse') {
      for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
        buffer.getChannelData(channel).reverse();
      }
    }
    audioSource = audioContext.createBufferSource();
    audioSource.buffer = buffer;
    audioSource.connect(audioContext.destination);
    audioSource.start();
    byId('audio-message').textContent = '';
  }

  function showAudioError(error) {
    byId('audio-message').textContent = `Audiofehler: ${error.message}`;
  }

  function animateScore(playerId, from, to) {
    const card = Array.from(byId('scoreboard').querySelectorAll('[data-player]'))
      .find((candidate) => candidate.dataset.player === playerId);
    const element = card?.querySelector('strong');
    if (!element) return;
    const previousFrame = scoreAnimations.get(playerId);
    if (previousFrame) cancelAnimationFrame(previousFrame);
    const started = performance.now();
    const duration = 550;
    function frame(now) {
      if (!element.isConnected) return;
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      element.textContent = QuizUI.formatPoints(Math.round(from + (to - from) * eased));
      if (progress < 1) scoreAnimations.set(playerId, requestAnimationFrame(frame));
      else scoreAnimations.delete(playerId);
    }
    scoreAnimations.set(playerId, requestAnimationFrame(frame));
  }

  function renderBoard(state) {
    const board = byId('board');
    board.innerHTML = state.categories.map((category, column) => {
      const tiles = [100, 200, 300, 400, 500].map((points, row) => {
        const status = state.board[`${column}-${row}`] || '';
        return `<div class="tile ${status === 'played' ? 'played' : ''}">${status === 'played' ? '' : points}</div>`;
      }).join('');
      return `<section class="category"><h2>${QuizUI.escapeHtml(category)}</h2>${tiles}</section>`;
    }).join('');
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
