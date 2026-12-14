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
  socket.on('disconnect', () => {
    connection.textContent = 'Verbindung unterbrochen …';
    render();
  });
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
  socket.on('buzz-accepted', () => {
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
  });
  socket.on('buzz-denied', () => {
    label.textContent = 'GESPERRT';
    byId('player-status').textContent = 'Dein Buzzer konnte nicht registriert werden. Bitte warte auf die Freigabe.';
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
    const playerBuzz = state.playerBuzz;
    const accepted = Boolean(playerBuzz?.position);
    buzzer.disabled = !socket.connected || !self?.connected || needsTeam || imageQuestion || state.answerRevealed || !state.buzzerOpen || Boolean(playerBuzz?.hasBuzzed) || Boolean(self?.eliminated);
    buzzer.classList.remove('buzzed');
    if (state.answerRevealed) {
      label.textContent = 'RUNDE BEENDET';
    } else if (playerBuzz?.isCurrent) {
      label.textContent = 'DU BIST DRAN!';
      buzzer.classList.add('buzzed');
    } else if (accepted) {
      label.textContent = `PLATZ ${playerBuzz.position}`;
    } else if (playerBuzz?.hasBuzzed) {
      label.textContent = 'BEREITS GEBUZZERT';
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
      : state.answerRevealed ? 'Die Antwort wurde aufgedeckt.'
      : !socket.connected ? 'Verbindung unterbrochen. Bitte warte auf die Wiederverbindung.'
      : playerBuzz?.isCurrent ? playerBuzz.wasFirst ? 'Du warst am schnellsten und bist dran!' : 'Du bist jetzt dran!'
        : accepted ? `${state.currentBuzz} war schneller. Du bist auf Platz ${playerBuzz.position}.`
        : playerBuzz?.hasBuzzed ? 'Deine Antwort war falsch. Warte auf die nächste Frage.'
        : state.currentBuzz ? `${state.currentBuzz} war schneller. Du kannst dich noch einreihen.`
        : state.buzzerOpen ? 'Jetzt schnell sein!' : 'Warte auf die nächste Frage …';
  }
})();
