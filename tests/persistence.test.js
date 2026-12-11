const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGame, loadQuestions } = require('../game');
const { loadGameState, saveGameState } = require('../persistence');

const questions = loadQuestions(require('../config').QUESTIONS_PATH);

function createTemporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'weihnachtsquiz-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('Spielstand wird gespeichert und mit offline markierten Spielern geladen', (t) => {
  const filePath = path.join(createTemporaryDirectory(t), 'nested', 'game-state.json');
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.dispatch('score', { playerId: 'a', delta: 350 });
  saveGameState(filePath, game.getState());
  game.dispatch('score', { playerId: 'a', delta: 50 });
  saveGameState(filePath, game.getState());
  const restoredState = loadGameState(filePath);
  const restoredGame = createGame(questions, restoredState);
  const player = restoredGame.snapshot('screen').players[0];

  assert.equal(player.score, 400);
  assert.equal(player.connected, false);
  assert.equal(restoredGame.snapshot('mod').scoreHistory.length, 2);
});

test('Fehlender Spielstand startet ein neues Spiel, beschädigte JSON-Datei meldet einen Fehler', (t) => {
  const filePath = path.join(createTemporaryDirectory(t), 'game-state.json');
  assert.equal(loadGameState(filePath), null);
  fs.writeFileSync(filePath, '{', 'utf8');
  assert.throws(() => loadGameState(filePath), /kein gültiges JSON/);
});
