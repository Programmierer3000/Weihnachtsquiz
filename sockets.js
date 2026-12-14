function registerSockets(io, game, modKey, persistState) {
  function persistCurrentState() {
    try {
      persistState(game.getState());
    } catch (error) {
      console.error('Spielstand konnte nicht gespeichert werden:', error);
      for (const connectedSocket of io.sockets.sockets.values()) {
        if (connectedSocket.handshake.auth?.key === modKey) {
          connectedSocket.emit(
            'action-error',
            'Spielstand konnte nicht gespeichert werden. Änderungen sind nach einem Neustart möglicherweise verloren.'
          );
        }
      }
    }
  }

  const battleTimer = setInterval(() => {
    if (game.advanceBattleTime()) {
      persistCurrentState();
      emitState(io, game, modKey);
    }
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
        team: payload.team || null,
        icon: payload.icon
      });
      if (!result.ok) {
        socket.emit('join-error', result.error);
        return;
      }
      playerId = result.player.id;
      socket.data.playerId = playerId;
      socket.join(`player:${playerId}`);
      socket.emit('joined', { id: playerId, name: result.player.name, team: result.player.team, icon: result.player.icon });
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('set-icon', (icon) => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst dem Spiel beitreten.');
      const result = game.setPlayerIcon(playerId, icon);
      if (!result.ok) return socket.emit('player-error', result.error);
      socket.emit('icon-updated', result.icon);
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('buzz', () => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.buzzer(playerId);
      if (!result.ok) return socket.emit('buzz-denied');
      socket.emit('buzz-accepted', { position: result.position });
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('answer', (answer) => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.submitAnswer(playerId, answer);
      if (!result.ok) return socket.emit('player-error', result.error);
      socket.emit('answer-accepted', { answer: result.answer });
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('battle-answer', (answer) => {
      if (!playerId) return socket.emit('player-error', 'Bitte zuerst einen Namen eingeben.');
      const result = game.submitBattleAnswer(playerId, answer);
      if (!result.ok) {
        socket.emit('player-error', result.error);
        persistCurrentState();
        emitState(io, game, modKey);
        return;
      }
      socket.emit('battle-result', { eliminated: result.eliminated });
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('moderator-action', ({ action, payload } = {}) => {
      if (!isModerator) return socket.emit('action-error', 'Keine Berechtigung.');
      if (action === 'newgame' && payload?.confirmed !== true) {
        return socket.emit('action-error', 'Neues Spiel muss bestätigt werden.');
      }
      const result = game.dispatch(action, payload);
      if (!result.ok) return socket.emit('action-error', result.error);
      persistCurrentState();
      emitState(io, game, modKey);
    });

    socket.on('disconnect', () => {
      if (playerId) {
        game.disconnectPlayer(playerId);
        persistCurrentState();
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
