(() => {
  const key = new URLSearchParams(location.search).get('key');
  const socket = io({ auth: { key } });
  const byId = (id) => document.getElementById(id);
  let state = null;
  socket.on('connect', () => { byId('mod-connection').textContent = 'Verbunden'; });
  socket.on('disconnect', () => { byId('mod-connection').textContent = 'Verbindung unterbrochen'; });
  socket.on('state', (nextState) => { state = nextState; render(); });
  socket.on('action-error', (error) => {
    if (state) byId('team-mode').checked = Boolean(state.settings?.teamsEnabled);
    window.alert(error);
  });

  function action(name, payload = {}) {
    socket.emit('moderator-action', { action: name, payload });
  }
  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', () => action(button.dataset.action, JSON.parse(button.dataset.payload || '{}')));
  });
  byId('open-buzzer').addEventListener('click', () => action('open', { open: !state?.buzzerOpen }));
  byId('right').addEventListener('click', () => action('right'));
  byId('wrong').addEventListener('click', () => action('wrong'));
  byId('reveal').addEventListener('click', () => action('reveal'));
  byId('next-question').addEventListener('click', () => action('nextQuestion'));
  byId('show-board').addEventListener('click', () => {
    if (state?.currentTile && !state.answerRevealed &&
        !window.confirm(state.series
          ? 'Zurück zum Spielfeld? Die Fragenserie wird pausiert.'
          : 'Zurück zum Spielfeld? Die laufende Frage wird abgebrochen.')) return;
    action('board');
  });
  byId('undo').addEventListener('click', () => action('undo'));
  byId('play-reversed').addEventListener('click', () => action('audio', { command: 'reverse' }));
  byId('stop-audio').addEventListener('click', () => action('audio', { command: 'stop' }));
  byId('play-original').addEventListener('click', () => action('audio', { command: 'original' }));
  byId('start-battle').addEventListener('click', () => action('battleStart', {
    durationSeconds: Number(byId('battle-duration').value)
  }));
  byId('end-battle').addEventListener('click', () => action('battleEnd'));
  byId('battle-correct').addEventListener('click', () => action('battleJudge', { correct: true }));
  byId('battle-incorrect').addEventListener('click', () => action('battleJudge', { correct: false }));
  byId('new-game').addEventListener('click', () => {
    if (window.confirm('Neues Spiel starten? Der Punktestand wird zurückgesetzt.')) action('newgame', { confirmed: true });
  });
  byId('team-mode').addEventListener('change', (event) => {
    action('teamMode', { enabled: event.target.checked });
  });
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input, textarea, select')) return;
    if (event.code === 'Space') { event.preventDefault(); action('open', { open: !state?.buzzerOpen }); }
    if (event.key.toLowerCase() === 'r') action('right');
    if (event.key.toLowerCase() === 'f') action('wrong');
  });

  function render() {
    if (!state) return;
    byId('show-board').disabled = !state.currentTile || Boolean(state.battle?.active);
    byId('next-question').hidden = !state.series || state.series.number >= state.series.total;
    byId('next-question').disabled = !state.answerRevealed;
    byId('team-mode').checked = Boolean(state.settings?.teamsEnabled);
    const board = byId('mod-board');
    board.innerHTML = state.categories.map((category, column) => {
      const cells = [100, 200, 300, 400, 500].map((points, row) => {
        const status = state.board[`${column}-${row}`] || '';
        const active = state.currentTile?.categoryIndex === column && state.currentTile?.levelIndex === row;
        const disabled = status === 'played' || state.battle?.active;
        return `<button class="mod-tile ${status === 'played' ? 'played' : ''}" ${disabled ? 'disabled' : ''} data-tile="${column}-${row}">${status === 'played' ? '❄' : points}</button>${active ? '<span aria-label="ausgewählt">●</span>' : ''}`;
      }).join('');
      return `<div class="mod-category"><strong>${QuizUI.escapeHtml(category)}</strong>${cells}</div>`;
    }).join('');
    board.querySelectorAll('[data-tile]').forEach((button) => {
      button.addEventListener('click', () => {
        const [categoryIndex, levelIndex] = button.dataset.tile.split('-').map(Number);
        action('tile', { categoryIndex, levelIndex });
      });
    });
    if (state.currentTile && state.question) {
      const { categoryIndex, levelIndex } = state.currentTile;
      byId('mod-category').textContent = state.categories[categoryIndex];
      byId('mod-value').textContent = `${(levelIndex + 1) * 100} Punkte${state.series ? ` · Frage ${state.series.number}/${state.series.total}` : ''}`;
      byId('mod-prompt').textContent = state.question.question || '';
      byId('mod-answer').textContent = `Antwort: ${state.question.answer || ''}`;
      byId('mod-notes').textContent = state.question.notes ? `Hinweis: ${state.question.notes}` : '';
      const modMedia = byId('mod-media');
      modMedia.replaceChildren();
      if (state.question.type === 'image' && state.question.media) {
        const image = document.createElement('img');
        image.src = state.question.media;
        image.alt = 'Beispielbild zur Frage';
        image.className = 'mod-image';
        modMedia.append(image);
      }
      byId('vote-results').hidden = state.question.type !== 'image';
      byId('vote-results').textContent = state.answerVotes?.length
        ? `Abstimmungen: ${state.answerVotes.map((vote) => `${vote.name}: ${vote.answer}`).join(' · ')}`
        : 'Noch keine Abstimmungen.';
    } else {
      byId('mod-category').textContent = 'Noch keine Frage gewählt';
      byId('mod-value').textContent = '';
      byId('mod-prompt').textContent = 'Wähle ein Feld auf dem Spielfeld.';
      byId('mod-answer').textContent = '';
      byId('mod-notes').textContent = '';
      byId('mod-media').replaceChildren();
      byId('vote-results').hidden = true;
    }
    byId('current-buzz').textContent = state.currentBuzz || '–';
    byId('buzz-order').textContent = state.buzzOrder.length ? ` · Reihenfolge: ${state.buzzOrder.join(' → ')}` : '';
    byId('open-buzzer').textContent = state.buzzerOpen ? 'Buzzer sperren' : 'Buzzer öffnen';
    const imageQuestion = state.question?.type === 'image';
    byId('open-buzzer').textContent = state.buzzerOpen
      ? imageQuestion ? 'Antworten sperren' : 'Buzzer sperren'
      : imageQuestion ? 'Antworten freigeben' : 'Buzzer öffnen';
    byId('right').hidden = imageQuestion;
    byId('wrong').hidden = imageQuestion;
    byId('mod-players').innerHTML = state.players.map((player) => `<div class="mod-player"><span>${QuizUI.escapeHtml(player.icon)} ${QuizUI.escapeHtml(player.name)}${player.team ? ` · ${QuizUI.escapeHtml(player.team)}` : ''}${player.connected ? '' : ' (offline)'}</span>${state.settings?.teamsEnabled ? '' : `<strong>${QuizUI.formatPoints(player.score)}</strong>`}<button data-score="${player.id}" data-delta="100">+100</button><button data-score="${player.id}" data-delta="-100">−100</button><button data-kick="${player.id}">Entfernen</button></div>`).join('');
    const teamScores = byId('mod-team-scores');
    teamScores.hidden = !state.settings?.teamsEnabled;
    teamScores.innerHTML = state.settings?.teamsEnabled
      ? state.teams.map((team) => `<strong>${QuizUI.escapeHtml(team.name)}: ${QuizUI.formatPoints(team.score)}</strong>`).join(' · ')
      : '';
    byId('mod-players').querySelectorAll('[data-score]').forEach((button) => button.addEventListener('click', () => action('score', { playerId: button.dataset.score, delta: Number(button.dataset.delta) })));
    byId('mod-players').querySelectorAll('[data-kick]').forEach((button) => button.addEventListener('click', () => action('kick', { playerId: button.dataset.kick })));
    byId('audio-controls').hidden = state.question?.type !== 'audio' || !state.question.media;
    byId('play-original').hidden = !state.answerRevealed;
    const battleQuestion = state.currentTile?.categoryIndex === 0 && state.question?.type === 'list';
    byId('battle-controls').hidden = !battleQuestion;
    byId('battle-controls').querySelector('label').hidden = Boolean(state.battle?.active);
    byId('battle-duration').hidden = Boolean(state.battle?.active);
    byId('start-battle').hidden = Boolean(state.battle);
    byId('end-battle').hidden = !state.battle?.active;
    const pending = state.battle?.active && state.battle.awaitingReview;
    byId('battle-pending').hidden = !pending;
    byId('battle-pending').textContent = pending ? `Antwort von ${state.battle.currentPlayer}: ${state.battle.pendingAnswer}` : '';
    byId('battle-correct').hidden = !pending;
    byId('battle-incorrect').hidden = !pending;
    byId('battle-answers').textContent = state.battle?.answers.length
      ? `Bisher: ${state.battle.answers.map((answer) => `${answer.player}: ${answer.text}`).join(' · ')}`
      : '';
    byId('battle-status').textContent = state.battle
      ? state.battle.active
        ? pending
          ? `Timer pausiert · ${state.battle.answers.length} bestätigte Antworten`
          : `${state.battle.currentPlayer} ist an der Reihe (${state.battle.timeLeft} Sek.) · ${state.battle.answers.length} Antworten`
        : state.battle.winner ? `Gewonnen: ${state.battle.winner}` : 'Runde beendet.'
      : '';
    byId('open-buzzer').hidden = Boolean(battleQuestion) || imageQuestion;
    byId('right').hidden = Boolean(battleQuestion) || imageQuestion;
    byId('wrong').hidden = Boolean(battleQuestion) || imageQuestion;
    byId('reveal').hidden = Boolean(state.battle?.active);
  }
})();
