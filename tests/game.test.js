const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createGame, loadQuestions } = require('../game');
const config = require('../config');

const questions = loadQuestions(config.QUESTIONS_PATH);
const IMAGE_CATEGORY_INDEX = questions.findIndex((category) => category.name === 'Real oder AI');
const SONG_CATEGORY_INDEX = questions.findIndex((category) => category.name === 'Song reversed');

function setup() {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 });
  game.dispatch('open', { open: true });
  return game;
}

function setupImageQuestions() {
  const imageQuestions = structuredClone(questions);
  imageQuestions[IMAGE_CATEGORY_INDEX].questions[0] = {
    type: 'image',
    series: ['AI', 'Real', 'AI'].map((answer, index) => ({
      type: 'image',
      question: 'Ist dieses Bild echt oder KI-generiert?',
      answer,
      media: `/media/${answer.toLowerCase()}/${index}.jpg`
    }))
  };
  return imageQuestions;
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

test('Zurück zum Spielfeld pausiert die Serie und erhält die Punkte', () => {
  const game = setup();
  game.buzzer('a');
  game.dispatch('right');
  assert.equal(game.dispatch('board').ok, true);
  const state = game.snapshot('screen');
  assert.equal(state.currentTile, null);
  assert.equal(state.board['1-0'], undefined);
  assert.equal(state.players[0].score, 100);
  assert.equal(game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 }).ok, true);
  assert.equal(game.snapshot('mod').answerRevealed, true);
  assert.equal(game.dispatch('nextQuestion').ok, true);
  assert.equal(game.snapshot('mod').series.number, 2);
});

test('Richtig vergibt Feldpunkte und deckt die Antwort innerhalb der Serie auf', () => {
  const game = setup();
  game.buzzer('a');
  assert.equal(game.dispatch('right').ok, true);
  const state = game.snapshot('mod');
  assert.equal(state.players[0].score, 100);
  assert.equal(state.board['1-0'], 'active');
  assert.equal(game.snapshot('screen').tileEffect, null);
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

test('Personen oder Teams spielen als einzelner Name mit eigener Wertung', () => {
  const game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Nordpol', team: 'Zuckerstangen' });

  game.dispatch('tile', { categoryIndex: 1, levelIndex: 0 });
  game.dispatch('open', { open: true });
  game.buzzer('a');
  assert.equal(game.dispatch('right').ok, true);
  assert.equal(game.snapshot('screen').players[0].score, 100);
  assert.equal(game.snapshot('screen').teams, undefined);
  assert.equal(game.snapshot('screen').settings, undefined);
  game.dispatch('undo');
  assert.equal(game.snapshot('screen').players[0].score, 0);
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

test('Alle auswählbaren Icons funktionieren beim Beitritt, Wechsel und Wiederverbinden', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const select = html.match(/<select id="join-icon"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(select);
  const icons = Array.from(select[1].matchAll(/<option value="([^"]+)">/g), (match) => match[1]);
  assert.ok(icons.length > 6);
  assert.equal(new Set(icons).size, icons.length);

  for (const icon of icons) {
    const game = createGame(questions);
    assert.equal(game.addPlayer({ id: 'a', name: 'Anna', icon }).ok, true, icon);
    assert.equal(game.setPlayerIcon('a', icon).ok, true, icon);
    const restored = createGame(questions, JSON.parse(JSON.stringify(game.getState())));
    assert.equal(restored.addPlayer({ id: 'a', name: 'Anna' }).player.icon, icon);
    assert.equal(restored.snapshot('screen').players[0].icon, icon);
  }
});

test('Real-oder-AI-Punkte gehen an richtige Antworten und sind rückgängig', () => {
  const game = createGame(setupImageQuestions());
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: IMAGE_CATEGORY_INDEX, levelIndex: 0 });
  game.dispatch('open', { open: true });
  game.submitAnswer('a', 'AI');
  game.submitAnswer('b', 'Real');
  game.dispatch('reveal');

  assert.deepEqual(game.snapshot('screen').players.map((player) => player.score), [100, 0]);
  game.dispatch('undo');
  assert.deepEqual(game.snapshot('screen').players.map((player) => player.score), [0, 0]);
});

test('Moderator sieht Antwort, Screen erst nach Freigabe', () => {
  const game = setup();
  assert.ok(game.snapshot('screen').question.question);
  assert.equal(game.snapshot('screen').question.answer, null);
  assert.equal(game.snapshot('mod').question.answer, 'Set (Seth)');
  game.dispatch('reveal');
  assert.equal(game.snapshot('screen').question.answer, 'Set (Seth)');
});

test('Antwort aufdecken markiert ein einzelnes Feld einmalig als gespielt', () => {
  const game = createGame(questions);
  game.dispatch('tile', { categoryIndex: 0, levelIndex: 0 });
  assert.equal(game.dispatch('reveal').ok, true);
  const firstEffect = game.snapshot('screen').tileEffect;
  assert.deepEqual(firstEffect, { id: 1, categoryIndex: 0, levelIndex: 0 });
  assert.equal(game.snapshot('screen').board['0-0'], 'played');

  game.dispatch('reveal');
  assert.deepEqual(game.snapshot('screen').tileEffect, firstEffect);
  game.dispatch('board');
  assert.equal(game.snapshot('screen').board['0-0'], 'played');
});

test('Song-Controls sind an eine Audiofrage gebunden und Original erst nach Auflösung', () => {
  const game = createGame(questions);
  assert.equal(game.dispatch('audio', { command: 'reverse' }).ok, false);
  game.dispatch('tile', { categoryIndex: SONG_CATEGORY_INDEX, levelIndex: 0 });
  assert.equal(game.dispatch('audio', { command: 'original' }).ok, false);
  assert.equal(game.dispatch('audio', { command: 'reverse' }).ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'reverse');
  assert.equal(game.snapshot('screen').audio.mediaReversed, true);
  game.dispatch('reveal');
  assert.equal(game.dispatch('audio', { command: 'original' }).ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'original');
  assert.equal(game.dispatch('audio', { command: 'invalid' }).ok, false);
  assert.equal(game.dispatch('board').ok, true);
  assert.equal(game.snapshot('screen').audio.command, 'stop');
  assert.equal(game.snapshot('screen').currentTile, null);
});

test('Song-Challenge ist die letzte Kategorie und enthält die Titel in den gewünschten Stufen', () => {
  const songCategory = questions[SONG_CATEGORY_INDEX];
  assert.equal(SONG_CATEGORY_INDEX, questions.length - 1);
  assert.equal(songCategory.name, 'Song reversed');
  assert.deepEqual(songCategory.questions.map((level) => level.series.map((entry) => entry.answer)), [
    ['All I Want for Christmas Is You', 'Go Tell It on the Mountain', 'Last Christmas'],
    ['Feliz Navidad', 'Jingle Bells', "Rockin' Around the Christmas Tree"],
    ['O Holy Night', 'Joy to the World', "It's Beginning to Look a Lot Like Christmas"],
    ['Carol of the Bells'],
    ['Here Comes Santa Claus']
  ]);
  assert.deepEqual(songCategory.questions.map((level) => level.series.length), [3, 3, 3, 1, 1]);
  assert.equal(songCategory.questions[0].series[0].mediaReversed, true);
  assert.equal(songCategory.questions[4].series[0].mediaReversed, false);

  for (const level of songCategory.questions) {
    for (const song of level.series) {
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', song.media.slice(1))));
    }
  }
});

test('Alte Spielstände behalten ihre Kategoriezuordnung nach dem Verschieben der Song-Challenge', () => {
  const game = createGame(questions, {
    board: { '3-1': 'played', '4-0': 'active' },
    seriesProgress: { '3-0': { index: 1, revealed: false } },
    currentTile: { categoryIndex: 3, levelIndex: 0 },
    answerRevealed: false,
    tileEffect: { id: 2, categoryIndex: 4, levelIndex: 1 }
  });
  const state = game.snapshot('mod');
  assert.equal(state.currentTile.categoryIndex, SONG_CATEGORY_INDEX);
  assert.equal(state.question.answer, 'Go Tell It on the Mountain');
  assert.equal(state.board[`${SONG_CATEGORY_INDEX}-1`], 'played');
  assert.deepEqual(game.snapshot('screen').tileEffect, { id: 2, categoryIndex: IMAGE_CATEGORY_INDEX, levelIndex: 1 });
});

test('Real oder AI erfasst geheime Antworten und wertet sie beim Aufdecken aus', () => {
  const game = createGame(setupImageQuestions());
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: IMAGE_CATEGORY_INDEX, levelIndex: 0 });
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
  assert.equal(game.snapshot('screen').tileEffect, null);
  assert.equal(game.snapshot('screen').board[`${IMAGE_CATEGORY_INDEX}-0`], 'active');
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'a').score, 100);
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'b').score, 0);
  game.dispatch('undo');
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'a').score, 0);
  assert.equal(game.submitAnswer('b', 'AI').ok, false);
  assert.equal(game.dispatch('nextQuestion').ok, true);
  assert.equal(game.snapshot('mod').series.number, 2);
});

test('Real-oder-AI-Bilder werden aus den Real- und AI-Ordnern den fünf Stufen zugeordnet', () => {
  const mediaDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'weihnachtsquiz-images-'));
  try {
    for (const [kind, folder] of [['real', 'Real Bilder'], ['ai', 'KI-Bilder']]) {
      const directory = path.join(mediaDirectory, kind, folder);
      fs.mkdirSync(directory, { recursive: true });
      for (let index = 1; index <= 12; index += 1) {
        fs.writeFileSync(path.join(directory, `Motiv ${index}.jpg`), 'fixture');
      }
    }

    const loadedQuestions = loadQuestions(config.QUESTIONS_PATH, mediaDirectory);
    const imageLevels = loadedQuestions.find((category) => category.name === 'Real oder AI').questions;
    assert.deepEqual(imageLevels.map((level) => level.series.length), [3, 3, 3, 3, 3]);
    assert.deepEqual(imageLevels[0].series.map((image) => image.answer), ['Real', 'AI', 'Real']);
    assert.equal(imageLevels[0].series[0].media, '/media/real/Real%20Bilder/Motiv%201.jpg');
    assert.equal(imageLevels[0].series[1].media, '/media/ai/KI-Bilder/Motiv%201.jpg');
  } finally {
    fs.rmSync(mediaDirectory, { recursive: true, force: true });
  }
});

test('Bildfragen ohne vollständige Bilder bleiben gesperrt und melden die nötige Anzahl', () => {
  const mediaDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'weihnachtsquiz-no-images-'));
  try {
    const game = createGame(loadQuestions(config.QUESTIONS_PATH, mediaDirectory));
    game.dispatch('tile', { categoryIndex: IMAGE_CATEGORY_INDEX, levelIndex: 0 });
    assert.equal(game.dispatch('open', { open: true }).ok, false);
    assert.match(game.dispatch('reveal').error, /mindestens 15 Bilder/);
  } finally {
    fs.rmSync(mediaDirectory, { recursive: true, force: true });
  }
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
  assert.deepEqual(game.submitBattleAnswer('a', 'Stille Nacht'), { ok: true, pending: true });
  assert.equal(game.snapshot('screen').battle.pendingAnswer, null);
  assert.equal(game.snapshot('mod').battle.pendingAnswer, 'Stille Nacht');
  assert.equal(game.advanceBattleTime(Date.now() + 100000), false);
  assert.equal(game.dispatch('battleJudge', { correct: true }).ok, true);
  assert.equal(game.snapshot('screen').battle.currentPlayer, 'Ben');
  assert.deepEqual(game.snapshot('screen').battle.answers, [{ player: 'Anna', text: 'Stille Nacht' }]);

  assert.deepEqual(game.submitBattleAnswer('b', 'Nicht im Spiel'), { ok: true, pending: true });
  assert.equal(game.dispatch('battleJudge', { correct: false }).ok, true);
  assert.equal(game.snapshot('screen').players.find((player) => player.id === 'b').eliminated, true);
  const deadline = game.getState().battle.deadline;
  assert.equal(game.advanceBattleTime(deadline + 1), true);

  const result = game.snapshot('screen');
  assert.equal(result.battle.active, false);
  assert.equal(result.battle.winner, 'Anna');
  assert.equal(result.question.items, null);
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
      if (question.series) {
        assert.ok(question.series.length > 0);
        for (const entry of question.series) {
          if (Array.isArray(entry)) {
            assert.equal(typeof entry[0], 'string');
            assert.equal(typeof entry[1], 'string');
          } else {
            assert.equal(typeof entry.question, 'string');
            if (entry.type === 'image') {
              assert.ok(['Real', 'AI'].includes(entry.answer));
            } else {
              assert.equal(typeof entry.answer, 'string');
            }
            assert.equal(typeof entry.media, 'string');
          }
        }
      } else {
        assert.equal(typeof question.question, 'string');
        assert.equal(typeof question.answer, 'string');
      }
    }
  }
  assert.deepEqual(questions[1].questions.map((question) => question.series.length), [20, 20, 20, 20, 20]);
  assert.deepEqual(questions[2].questions.map((question) => question.series.length), [5, 5, 5, 5, 3]);
  assert.ok(questions[IMAGE_CATEGORY_INDEX].questions.every((question) => question.series?.length === 3 || /Aktuell gefunden: \d+\/15/.test(question.notes)));
  assert.equal(questions[SONG_CATEGORY_INDEX].questions.length, 5);
});

test('Serienfortschritt wird gespeichert, zählt jede Frage und markiert erst das letzte Feld', () => {
  let game = setup();
  assert.equal(game.dispatch('nextQuestion').ok, false);
  game.buzzer('a');
  assert.equal(game.dispatch('right').ok, true);
  assert.equal(game.dispatch('right').ok, false);
  assert.equal(game.dispatch('nextQuestion').ok, true);
  game = createGame(questions, JSON.parse(JSON.stringify(game.getState())));
  assert.deepEqual(game.snapshot('mod').series, { number: 2, total: 20 });
  assert.equal(game.snapshot('screen').question.answer, null);
  game.dispatch('open', { open: true });
  game.buzzer('a');
  game.dispatch('right');
  assert.equal(game.snapshot('mod').players[0].score, 200);
  for (let index = 2; index < 20; index += 1) {
    assert.equal(game.dispatch('nextQuestion').ok, true);
    assert.equal(game.dispatch('reveal').ok, true);
    assert.equal(game.snapshot('screen').board['1-0'], index === 19 ? 'played' : 'active');
  }
  assert.equal(game.dispatch('nextQuestion').ok, false);
  assert.deepEqual(game.snapshot('screen').tileEffect, { id: 1, categoryIndex: 1, levelIndex: 0 });
});

test('Eine ausstehende Battle-Royale-Bewertung übersteht einen Neustart ohne Zeitablauf', () => {
  let game = createGame(questions);
  game.addPlayer({ id: 'a', name: 'Anna' });
  game.addPlayer({ id: 'b', name: 'Ben' });
  game.dispatch('tile', { categoryIndex: 0, levelIndex: 3 });
  game.dispatch('battleStart', { durationSeconds: 5 });
  assert.equal(game.submitBattleAnswer('a', '1. Mose').ok, true);
  assert.equal(game.submitBattleAnswer('a', '2. Mose').ok, false);
  game = createGame(questions, JSON.parse(JSON.stringify(game.getState())));
  assert.equal(game.snapshot('mod').battle.pendingAnswer, '1. Mose');
  assert.equal(game.snapshot('player', 'b').battle.pendingAnswer, null);
  assert.equal(game.advanceBattleTime(Date.now() + 100000), false);
  assert.equal(game.dispatch('battleJudge', { correct: 'true' }).ok, false);
  assert.equal(game.dispatch('battleJudge', { correct: true }).ok, true);
  assert.equal(game.dispatch('battleJudge', { correct: true }).ok, false);
  assert.equal(game.snapshot('screen').battle.currentPlayer, 'Ben');
});

test('Ein älterer Spielstand mit aktiver Kachel bleibt auflösbar', () => {
  const game = createGame(questions, {
    currentTile: { categoryIndex: 1, levelIndex: 0 },
    board: { '1-0': 'active' },
    answerRevealed: false
  });
  assert.deepEqual(game.snapshot('screen').series, { number: 1, total: 20 });
  assert.equal(game.dispatch('reveal').ok, true);
  assert.equal(game.dispatch('nextQuestion').ok, true);
});
