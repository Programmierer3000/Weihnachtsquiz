(() => {
  const socket = io();
  const byId = (id) => document.getElementById(id);
  const connection = byId('connection');
  const form = byId('join-form');
  const input = byId('player-name');
  const joinTeam = byId('join-team');
  const buzzer = byId('buzzer');
  const label = byId('buzzer-label');
  const battleForm = byId('battle-form');
  const teamForm = byId('team-form');
  const storageId = 'weihnachtsquiz-player-id';
  let playerId = localStorage.getItem(storageId);
  let joined = false;
  let state = null;
  if (!playerId) {
    playerId = crypto.randomUUID();
    localStorage.setItem(storageId, playerId);
  }
  input.value = localStorage.getItem('weihnachtsquiz-player-name') || '';

  socket.on('connect', () => {
    connection.textContent = 'Verbunden';
    const savedName = localStorage.getItem('weihnachtsquiz-player-name');
    if (savedName) socket.emit('join', {
      id: playerId, name: savedName, team: localStorage.getItem('weihnachtsquiz-player-team')
    });
  });
  socket.on('disconnect', () => { connection.textContent = 'Verbindung unterbrochen …'; });
  socket.on('joined', ({ name, team }) => {
    joined = true;
    input.value = name;
    localStorage.setItem('weihnachtsquiz-player-name', name);
    if (team) localStorage.setItem('weihnachtsquiz-player-team', team);
    form.hidden = true;
    byId('game-panel').hidden = false;
    byId('join-error').textContent = '';
  });
  socket.on('join-error', (error) => { byId('join-error').textContent = error; });
  socket.on('state', (nextState) => {
    state = nextState;
    const teamsEnabled = Boolean(state.settings?.teamsEnabled);
    byId('join-team-label').hidden = !teamsEnabled;
    joinTeam.hidden = !teamsEnabled;
    joinTeam.required = teamsEnabled;
    if (teamsEnabled && localStorage.getItem('weihnachtsquiz-player-team')) {
      joinTeam.value = localStorage.getItem('weihnachtsquiz-player-team');
    }
    render();
  });
  socket.on('buzz-accepted', ({ position }) => {
    label.textContent = position === 1 ? 'DU BIST DRAN!' : `PLATZ ${position}`;
    byId('player-status').textContent = position === 1 ? 'Du hast den Buzzer zuerst gedrückt!' : 'Du bist in der Buzzer-Reihenfolge.';
    buzzer.classList.add('buzzed');
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
  });
  socket.on('buzz-denied', () => {
    label.textContent = 'ZU SPÄT';
    byId('player-status').textContent = 'Der Buzzer ist gesperrt oder jemand war schneller.';
    buzzer.disabled = true;
    if (navigator.vibrate) navigator.vibrate(180);
  });
  socket.on('player-error', (error) => { byId('player-status').textContent = error; });
  socket.on('answer-accepted', ({ answer }) => {
    byId('player-status').textContent = `Deine Antwort „${answer}“ ist gespeichert.`;
    document.querySelectorAll('.answer-choice').forEach((button) => { button.disabled = true; });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    socket.emit('join', { id: playerId, name: input.value, team: joinTeam.value });
  });
  teamForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const self = state?.players.find((player) => player.id === playerId);
    if (!self) return;
    socket.emit('join', { id: playerId, name: self.name, team: byId('team-choice').value });
  });
  buzzer.addEventListener('click', () => {
    if (buzzer.disabled) return;
    buzzer.disabled = true;
    socket.emit('buzz');
  });
  battleForm.addEventListener('submit', (event) => {
    event.preventDefault();
    socket.emit('battle-answer', byId('battle-answer').value);
    byId('battle-answer').value = '';
  });
  document.querySelectorAll('.answer-choice').forEach((button) => {
    button.addEventListener('click', () => socket.emit('answer', button.dataset.answer));
  });

  function render() {
    if (!joined || !state) return;
    const self = state.players.find((player) => player.id === playerId);
    const teamsEnabled = Boolean(state.settings?.teamsEnabled);
    const needsTeam = teamsEnabled && !self?.team;
    teamForm.hidden = !needsTeam;
    byId('player-score').textContent = self
      ? teamsEnabled
        ? `${self.team || 'Kein Team'} · ${QuizUI.formatPoints(state.teams.find((team) => team.name === self.team)?.score || 0)} Punkte`
        : `${self.name} · ${QuizUI.formatPoints(self.score)} Punkte`
      : '';
    const imageQuestion = state.question?.type === 'image';
    const battleQuestion = state.currentTile?.categoryIndex === 0 && state.question?.type === 'list';
    const choices = document.querySelector('.answer-buttons');
    choices.hidden = !imageQuestion || !state.buzzerOpen || state.answerRevealed;
    battleForm.hidden = !battleQuestion || !state.battle?.active || !state.battle.isMyTurn;
    buzzer.hidden = needsTeam || imageQuestion || battleQuestion;
    document.querySelectorAll('.answer-choice').forEach((button) => {
      button.disabled = Boolean(state.playerAnswer) || Boolean(self?.eliminated);
    });
    const accepted = state.buzzOrder?.includes(playerId);
    buzzer.disabled = imageQuestion || !state.buzzerOpen || Boolean(accepted) || Boolean(self?.eliminated);
    buzzer.classList.remove('buzzed');
    if (accepted) {
      const position = state.buzzOrder.indexOf(playerId) + 1;
      label.textContent = position === 1 ? 'DU BIST DRAN!' : `PLATZ ${position}`;
      buzzer.classList.add('buzzed');
    } else {
      label.textContent = state.buzzerOpen ? 'BUZZERN!' : 'GESPERRT';
    }
    byId('player-status').textContent = state.playerAnswer
      ? `Deine Antwort „${state.playerAnswer}“ ist gespeichert.`
      : self?.eliminated
      ? 'Du bist ausgeschieden.'
      : needsTeam
        ? 'Wähle ein Team, um mitzuspielen.'
      : state.battle?.active
        ? state.battle.isMyTurn
          ? `Du bist dran · ${state.battle.timeLeft} Sekunden`
          : `${state.battle.currentPlayer} ist dran · ${state.battle.timeLeft} Sekunden`
        : state.battle
          ? state.battle.winner ? `Gewonnen: ${state.battle.winner}` : 'Battle Royale beendet.'
          : battleQuestion
            ? 'Warte auf den Start der Battle-Royale-Runde.'
      : accepted ? 'Dein Buzzer ist registriert.' : state.buzzerOpen ? 'Jetzt schnell sein!' : 'Warte auf die nächste Frage …';
  }
})();
