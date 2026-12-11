(() => {
  const key = new URLSearchParams(location.search).get('key');
  const socket = io({ auth: { key } });
  const byId = (id) => document.getElementById(id);
  let state = null;
  socket.on('connect', () => { byId('mod-connection').textContent = 'Verbunden'; });
  socket.on('disconnect', () => { byId('mod-connection').textContent = 'Verbindung unterbrochen'; });
  socket.on('state', (nextState) => { state = nextState; render(); });
  socket.on('action-error', (error) => window.alert(error));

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
  byId('undo').addEventListener('click', () => action('undo'));
  byId('play-reversed').addEventListener('click', () => action('audio', { command: 'reverse' }));
  byId('stop-audio').addEventListener('click', () => action('audio', { command: 'stop' }));
  byId('play-original').addEventListener('click', () => action('audio', { command: 'original' }));
  byId('new-game').addEventListener('click', () => {
    if (window.confirm('Neues Spiel starten? Der Punktestand wird zurückgesetzt.')) action('newgame', { confirmed: true });
  });
  document.addEventListener('keydown', (event) => {
    if (event.target.matches('input, textarea, select')) return;
    if (event.code === 'Space') { event.preventDefault(); action('open', { open: !state?.buzzerOpen }); }
    if (event.key.toLowerCase() === 'r') action('right');
    if (event.key.toLowerCase() === 'f') action('wrong');
  });

  function render() {
    if (!state) return;
    const board = byId('mod-board');
    board.innerHTML = state.categories.map((category, column) => {
      const cells = [100, 200, 300, 400, 500].map((points, row) => {
        const status = state.board[`${column}-${row}`] || '';
        const active = state.currentTile?.categoryIndex === column && state.currentTile?.levelIndex === row;
        return `<button class="mod-tile ${status === 'played' ? 'played' : ''}" ${status === 'played' ? 'disabled' : ''} data-tile="${column}-${row}">${status === 'played' ? '❄' : points}</button>${active ? '<span aria-label="ausgewählt">●</span>' : ''}`;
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
      byId('mod-value').textContent = `${(levelIndex + 1) * 100} Punkte`;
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
    byId('mod-players').innerHTML = state.players.map((player) => `<div class="mod-player"><span>${QuizUI.escapeHtml(player.name)}${player.connected ? '' : ' (offline)'}</span><strong>${QuizUI.formatPoints(player.score)}</strong><button data-score="${player.id}" data-delta="100">+100</button><button data-score="${player.id}" data-delta="-100">−100</button><button data-kick="${player.id}">Entfernen</button></div>`).join('');
    byId('mod-players').querySelectorAll('[data-score]').forEach((button) => button.addEventListener('click', () => action('score', { playerId: button.dataset.score, delta: Number(button.dataset.delta) })));
    byId('mod-players').querySelectorAll('[data-kick]').forEach((button) => button.addEventListener('click', () => action('kick', { playerId: button.dataset.kick })));
    byId('audio-controls').hidden = state.question?.type !== 'audio' || !state.question.media;
    byId('play-original').hidden = !state.answerRevealed;
  }
})();
