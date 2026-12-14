const test = require('node:test');
const assert = require('node:assert/strict');
const { createGame, loadQuestions } = require('../game');

const questions = loadQuestions(require('../config').QUESTIONS_PATH);

function setup() {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 });
  game.dispatch('open', { open: true });
  return game;
}

test('Buzzer speichert die Reihenfolge und weist doppelte Buzzes ab', () => {
  const game = setup();
  assert.deepEqual(game.buzzer('b'), { ok: true, position: 1 });
  assert.deepEqual(game.buzzer('a'), { ok: true, position: 2 });
  assert.deepEqual(game.buzzer('b'), { ok: false });
  assert.equal(game.snapshot('mod').currentBuzz, 'Ben');
});

test('Spieler erhalten ihren eigenen Buzzerstatus und sehen den aktuellen Gewinner', () => {
  const game = setup();
  game.buzzer('a');
  assert.deepEqual(game.snapshot('player', 'a').playerBuzz, { position: 1, hasBuzzed: true, wasFirst: true, isCurrent: true });
  assert.deepEqual(game.snapshot('player', 'b').playerBuzz, { position: 0, hasBuzzed: false, wasFirst: false, isCurrent: false });
  assert.equal(game.snapshot('player', 'b').currentBuzz, 'Anna');
  game.buzzer('b');
  assert.deepEqual(game.snapshot('player', 'b').playerBuzz, { position: 2, hasBuzzed: true, wasFirst: false, isCurrent: false });
  game.dispatch('wrong');
  assert.deepEqual(game.snapshot('player', 'a').playerBuzz, { position: 0, hasBuzzed: true, wasFirst: true, isCurrent: false });
  assert.deepEqual(game.snapshot('player', 'b').playerBuzz, { position: 1, hasBuzzed: true, wasFirst: false, isCurrent: true });
  assert.equal(game.snapshot('screen').playerBuzz, null);
});

test('Auflösen sperrt den Buzzer und verhindert ein erneutes Öffnen', () => {
  const game = setup();
  game.dispatch('reveal');
  assert.equal(game.snapshot('player', 'a').buzzerOpen, false);
  assert.equal(game.buzzer('a').ok, false);
  assert.equal(game.dispatch('open', { open: true }).ok, false);
});

test('Zurück zum Spielfeld erhält Punkte und gespielte Felder', () => {
  const game = setup();
  game.buzzer('a');
  game.dispatch('right');
  assert.equal(game.dispatch('board').ok, true);
  const state = game.snapshot('screen');
  assert.equal(state.currentTile, null);
  assert.equal(state.board['1-0'], 'played');
  assert.equal(state.players[0].score, 100);
});

test('Richtig vergibt Feldpunkte, schließt das Feld und deckt die Antwort auf', () => {
  const game = setup();
  game.buzzer('a');
  assert.equal(game.dispatch('right').ok, true);
  const state = game.snapshot('mod');
  assert.equal(state.players[0].score, 100);
  assert.equal(state.board['1-0'], 'played');
  assert.deepEqual(game.snapshot('screen').tileEffect, { id: 1, categoryIndex: 1, levelIndex: 0 });
  assert.equal(game.snapshot('player', 'a').tileEffect, null);
  assert.equal(state.answerRevealed, true);
});

test('Falsch zieht Punkte ab und gibt den Buzzer an den Nächsten weiter', () => {
  const game = setup();
  game.buzzer('a');
  game.buzzer('b');
  assert.equal(game.dispatch('wrong').ok, true);
  const state = game.snapshot('mod');
  assert.equal(state.players[0].score, -100);
  assert.equal(state.currentBuzz, 'Ben');
  assert.equal(game.buzzer('a').ok, false);
});

test('Gesperrter Buzzer und gespielte Felder lassen sich nicht auswählen', () => {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  assert.equal(game.buzzer('a').ok, false);
  game.dispatch('tile', { categoryIndex: 0, levelIndex: 0 });
  game.dispatch('right');
  assert.equal(game.dispatch('tile', { categoryIndex: 0, levelIndex: 0 }).ok, false);
});

test('Punktevergabe kann rückgängig gemacht werden', () => {
  const game = setup();
  game.dispatch('score', { playerId: 'a', delta: 250 });
  game.dispatch('undo');
  assert.equal(game.snapshot('mod').players[0].score, 0);
});

test('Teammodus verlangt Teamwahl und vergibt Punkte an das Team mit Undo', () => {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  assert.equal(game.dispatch('teamMode', { enabled: true }).ok, true);
  assert.equal(game.addPlayer({ id: 'a', name: 'Anna' }).ok, false);
  assert.equal(game.addPlayer({ id: 'a', name: 'Anna', team: 'Nordpol' }).ok, true);
  assert.equal(game.addPlayer({ id: 'b', name: 'Ben', team: 'Zuckerstangen' }).ok, true);

  game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 });
  game.dispatch('open', { open: true });
  game.buzzer('a');
  assert.equal(game.dispatch('right').ok, true);
  assert.deepEqual(game.snapshot('screen').teams, [
    { name: 'Nordpol', score: 100 },
    { name: 'Zuckerstangen', score: 0 }
  ]);
  assert.equal(game.snapshot('screen').players[0].score, 0);
  game.dispatch('undo');
  assert.equal(game.snapshot('screen').teams[0].score, 0);
});

test('Weihnachts-Icons werden validiert und beim Wiederverbinden und Wiederherstellen erhalten', () => {
  const game = createGame(questions);
  assert.equal(game.addPlayer({ id: 'a', name: 'Anna', icon: '🧝' }).ok, true);
  assert.equal(game.snapshot('screen').players[0].icon, '🧝');
  assert.equal(game.setPlayerIcon('a', '🎁').ok, true);
  assert.equal(game.setPlayerIcon('a', '<script>').ok, false);
  assert.equal(game.addPlayer({ id: 'a', name: 'Geändert', icon: 'ungültig' }).ok, false);
  assert.equal(game.snapshot('mod').players[0].name, 'Anna');
  assert.equal(game.snapshot('mod').players[0].icon, '🎁');
  game.disconnectPlayer('a');
  assert.equal(game.setPlayerIcon('a', '🎄').ok, false);
  const restored = createGame(questions, JSON.parse(JSON.stringify(game.getState())));
  assert.equal(restored.addPlayer({ id: 'a', name: 'Anna' }).ok, true);
  assert.equal(restored.snapshot('player', 'a').players[0].icon, '🎁');
  assert.equal(restored.addPlayer({ id: 'b', name: 'Ben', icon: 'ungültig' }).ok, false);
});

test('Alte Spielstände ohne Icon erhalten beim Wiederverbinden ein Standard-Icon', () => {
  const game = createGame(questions, { players: [{ id: 'a', name: 'Anna', connected: false, score: 0 }] });
  assert.equal(game.snapshot('screen').players[0].icon, '🎅');
  assert.equal(game.addPlayer({ id: 'a', name: 'Anna' }).player.icon, '🎅');
});

test('Teammodus lässt sich nach Beginn des Spiels nicht mehr umschalten', () => {
  const game = createGame(questions);
  game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 });
  assert.equal(game.dispatch('teamMode', { enabled: true }).ok, false);
  assert.equal(game.snapshot('screen').settings.teamsEnabled, false);
});

test('Real-oder-AI-Punkte gehen im Teammodus an das jeweilige Team und sind rückgängig', () => {
  const game = createGame(questions);
  game.dispatch('teamMode', { enabled: true });
  game.addPlayer({ id: 'a', name: 'Anna', team: 'Nordpol' });
  game.addPlayer({ id: 'b', name: 'Ben', team: 'Zuckerstangen' });
  game.dispatch('tile', { categoryIndex: 4, levelIndex: 0 });
  game.dispatch('open', { open: true });
  game.submitAnswer('a', 'AI');
  game.submitAnswer('b', 'AI');
  game.dispatch('reveal');

  assert.deepEqual(game.snapshot('screen').teams.map((team) => team.score), [100, 100]);
  game.dispatch('undo');
  assert.deepEqual(game.snapshot('screen').teams.map((team) => team.score), [0, 0]);
});

test('Moderator sieht Antwort, Screen erst nach Freigabe', () => {
  const game = setup();
  assert.ok(game.snapshot('screen').question.question);
  assert.equal(game.snapshot('screen').question.answer, null);
  assert.equal(game.snapshot('mod').question.answer, 'Die Arche.');
  game.dispatch('reveal');
  assert.equal(game.snapshot('screen').question.answer, 'Die Arche.');
});

test('Antwort aufdecken markiert das Feld einmalig als gespielt und Board löscht es nicht', () => {
  const game = setup();
  assert.equal(game.dispatch('reveal').ok, true);
  const firstEffect = game.snapshot('screen').tileEffect;
  assert.deepEqual(firstEffect, { id: 1, categoryIndex: 1, levelIndex: 0 });
  assert.equal(game.snapshot('screen').board['1-0'], 'played');

  game.dispatch('reveal');
  assert.deepEqual(game.snapshot('screen').tileEffect, firstEffect);
  game.dispatch('board');
  assert.equal(game.snapshot('screen').board['1-0'], 'played');
});

test('Song-Controls sind an eine Audiofrage gebunden und Original erst nach Auflösung', () => {
  const game = createGame(questions);
  assert.equal(game.dispatch('audio', { command: 'reverse' }).ok, false);
  game.dispatch('tile', { categoryIndex: 3, levelIndex: 0 });
  assert.equal(game.dispatch('audio', { command: 'original' }).ok, false);
  assert.equal(game.dispatch('audio', { command: 'reverse' }).ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'reverse');
  game.dispatch('reveal');
  assert.equal(game.dispatch('audio', { command: 'original' }).ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'original');
  assert.equal(game.dispatch('audio', { command: 'invalid' }).ok, false);
  assert.equal(game.dispatch('board').ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'stop');
  assert.equal(game.snapshot('screen').currentTile, null);
});

test('Real oder AI erfasst geheime Antworten und wertet sie beim Aufdecken aus', () => {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: 4, levelIndex: 0 });
  game.dispatch('open', { open: true });

  assert.equal(game.submitAnswer('a', 'AI').ok, true);
  assert.equal(game.submitAnswer('a', 'Real').ok, false);
  assert.equal(game.submitAnswer('b', 'Real').ok, true);
  assert.equal(game.snapshot('screen').question.answer, null);
  assert.equal(game.snapshot('screen').answerVotes, undefined);
  assert.equal(game.snapshot('player', 'a').playerAnswer, 'AI');
  assert.equal(game.snapshot('mod').answerVotes.length, 2);

  game.dispatch('reveal');
  assert.equal(game.snapshot('screen').question.answer, 'AI');
  assert.deepEqual(game.snapshot('screen').answerSummary, { Real: 1, AI: 1 });
  assert.deepEqual(game.snapshot('screen').tileEffect, { id: 1, categoryIndex: 4, levelIndex: 0 });
  assert.equal(game.snapshot('screen').board['4-0'], 'played');
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'a').score, 100);
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'b').score, 0);
  game.dispatch('undo');
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'a').score, 0);
  assert.equal(game.submitAnswer('b', 'AI').ok, false);
});

test('Battle Royale ordnet Züge, eliminiert falsche Antworten und beendet Timer ab', () => {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.addPlayer({ id: 'c', name: 'Chris' });
  game.dispatch('tile', { categoryIndex: 0, levelIndex: 0 });

  assert.equal(game.dispatch('battleStart', { durationSeconds: 4 }).ok, false);
  assert.equal(game.dispatch('battleStart', { durationSeconds: 5 }).ok, true);
  assert.equal(game.snapshot('player', 'a').battle.isMyTurn, true);
  assert.equal(game.snapshot('screen').question.items, null);
  assert.equal(game.dispatch('reveal').ok, false);
  assert.equal(game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 }).ok, false);
  assert.deepEqual(game.submitBattleAnswer('a', 'Fortnite'), { ok: true, eliminated: false });
  assert.equal(game.snapshot('screen').battle.currentPlayer, 'Ben');
  assert.deepEqual(game.snapshot('screen').battle.answers, [{ player: 'Anna', text: 'Fortnite' }]);

  assert.deepEqual(game.submitBattleAnswer('b', 'Nicht im Spiel'), { ok: true, eliminated: true });
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'b').eliminated, true);
  const deadline = game.getState().battle.deadline;
  assert.equal(game.advanceBattleTime(deadline + 1), true);

  const result = game.snapshot('screen');
  assert.equal(result.battle.active, false);
  assert.equal(result.battle.winner, 'Anna');
  assert.equal(result.question.items.length, 5);
  assert.deepEqual(result.tileEffect, { id: 1, categoryIndex: 0, levelIndex: 0 });
  assert.equal(result.board['0-0'], 'played');
  assert.equal(result.players.find((player) => player.id === 'a').score, 100);
});

test('Fragen enthalten fünf Kategorien mit je fünf gültigen Beispieldaten', () => {
  assert.equal(questions.length, 5);
  for (const category of questions) {
    assert.equal(category.questions.length, 5);
    for (const question of category.questions) {
      assert.ok(['text', 'emoji', 'audio', 'image', 'list'].includes(question.type));
      assert.equal(typeof question.question, 'string');
      assert.equal(typeof question.answer, 'string');
    }
  }
});
