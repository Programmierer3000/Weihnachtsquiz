const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'screen.js'), 'utf8');

function setup({ blocked = false } = {}) {
  const elements = new Map();
  const listeners = new Map();
  const timers = new Map();
  const starts = [];
  const requestedMedia = [];
  let stateHandler;
  let nextTimer = 0;
  let resumeCalls = 0;
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, {
      textContent: '', innerHTML: '', hidden: false,
      style: { setProperty() {} }, replaceChildren() {}, append() {}
    });
    return elements.get(id);
  };
  class MockAudioContext {
    constructor() {
      this.state = 'suspended';
      this.destination = {};
    }
    resume() {
      resumeCalls += 1;
      if (blocked) return new Promise(() => {});
      this.state = 'running';
      if (this.onstatechange) this.onstatechange();
      return Promise.resolve();
    }
    decodeAudioData() {
      return Promise.resolve({ numberOfChannels: 1, getChannelData: () => new Float32Array([1, 2]) });
    }
    createBufferSource() {
      return {
        connect() {},
        stop() {},
        start() { starts.push(true); }
      };
    }
  }
  const context = {
    io: () => ({ on: (name, handler) => { if (name === 'state') stateHandler = handler; } }),
    document: {
      getElementById: element,
      addEventListener: (name, handler) => listeners.set(name, handler)
    },
    window: {
      addEventListener() {},
      setTimeout: (callback) => { const id = ++nextTimer; timers.set(id, callback); return id; },
      clearTimeout: (id) => timers.delete(id)
    },
    AudioContext: MockAudioContext,
    QuizUI: { escapeHtml: String },
    fetch: async (url) => {
      if (url === '/api/join-qr') return { ok: true, json: async () => ({ qrCode: 'qr', joinUrl: 'url' }) };
      requestedMedia.push(url);
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
    }
  };
  vm.runInNewContext(script, context);
  return {
    element, starts, requestedMedia,
    get resumeCalls() { return resumeCalls; },
    unblock() { blocked = false; },
    gesture() { listeners.get('pointerdown')({ isTrusted: true }); },
    runTimers() {
      for (const [id, callback] of [...timers]) {
        timers.delete(id);
        callback();
      }
    },
    state(audio) {
      stateHandler({ players: [], snow: 0, currentTile: null, categories: [], board: {}, audio });
    }
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const play = { id: 1, command: 'reverse', media: '/song.wav', mediaReversed: true };

test('Moderatorbefehl startet Audio automatisch, wenn Autoplay erlaubt ist', async () => {
  const screen = setup();
  screen.state(play);
  await flush();
  assert.equal(screen.starts.length, 1);
  assert.match(screen.element('audio-message').textContent, /läuft/);
});

test('Blockiertes Audio wird angezeigt und ein neuer Freigabeversuch spielt den vorgemerkten Befehl', async () => {
  const screen = setup({ blocked: true });
  screen.state(play);
  screen.runTimers();
  assert.match(screen.element('audio-message').textContent, /Audio blockiert/);
  screen.unblock();
  screen.gesture();
  await flush();
  assert.equal(screen.resumeCalls, 2);
  assert.equal(screen.starts.length, 1);
});

test('Stop löscht einen bei blockiertem Audio vorgemerkten Befehl', async () => {
  const screen = setup({ blocked: true });
  screen.state(play);
  screen.state({ ...play, id: 2, command: 'stop' });
  screen.unblock();
  screen.gesture();
  await flush();
  assert.equal(screen.starts.length, 0);
});

test('Bei blockiertem Audio wird nur der neueste Startbefehl abgespielt', async () => {
  const screen = setup({ blocked: true });
  screen.state(play);
  screen.state({ ...play, id: 2, media: '/next.wav' });
  screen.unblock();
  screen.gesture();
  await flush();
  assert.equal(screen.starts.length, 1);
  assert.deepEqual(screen.requestedMedia, ['/next.wav']);
});
