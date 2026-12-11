function registerSockets(io, game, modKey) {
  const battleTimer = setInterval(() => {
    if (game.advanceBattleTime()) emitState(io, game, modKey);
  }, 250);
  battleTimer.unref();

  io.on('connection', (socket) => {
    const isModerator = socket.handshake.auth?.key === modKey;
    let playerId = null;
    socket.emit('state', game.snapshot(isModerator ? 'mod' : 'screen'));

    socket.on('join', (payload = {}) => {
      const result = game.addPlayer({
        id: String(payload.id || ''),
        name: payload.name,
        team: payload.team || null
      });
      if (!result.ok) {
        socket.emit('join-error', result.error);
        return;
      }
      playerId = result.player.id;
      socket.data.playerId = playerId;
      socket.join(`player:${playerId}`);
      socket.emit('joined', { id: playerId, name: result.player.name, team: result.player.team });
      emitState(io, game, modKey);
    });

    socket.on('buzz', () => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.buzzer(playerId);
      if (!result.ok) return socket.emit('buzz-denied');
      socket.emit('buzz-accepted', { position: result.position });
      emitState(io, game, modKey);
    });

    socket.on('answer', (answer) => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.submitAnswer(playerId, answer);
      if (!result.ok) return socket.emit('player-error', result.error);
      socket.emit('answer-accepted', { answer: result.answer });
      emitState(io, game, modKey);
    });

    socket.on('battle-answer', (answer) => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.submitBattleAnswer(playerId, answer);
      if (!result.ok) {
        socket.emit('player-error', result.error);
        emitState(io, game, modKey);
        return;
      }
      socket.emit('battle-result', { eliminated: result.eliminated });
      emitState(io, game, modKey);
    });

    socket.on('moderator-action', ({ action, payload } = {}) => {
      if (!isModerator) return socket.emit('action-error', 'Keine Berechtigung.');
      if (action === 'newgame' && payload?.confirmed !== true) {
        return socket.emit('action-error', 'Neues Spiel muss bestätigt werden.');
      }
      const result = game.dispatch(action, payload);
      if (!result.ok) return socket.emit('action-error', result.error);
      emitState(io, game, modKey);
    });

    socket.on('disconnect', () => {
      if (playerId) {
        game.disconnectPlayer(playerId);
        emitState(io, game);
      }
    });
  });
}

function emitState(io, game, modKey) {
  for (const socket of io.sockets.sockets.values()) {
    const isModerator = socket.handshake.auth?.key === modKey;
    const view = isModerator ? 'mod' : socket.data.playerId ? 'player' : 'screen';
    socket.emit('state', game.snapshot(view, socket.data.playerId));
  }
}

module.exports = { registerSockets };
