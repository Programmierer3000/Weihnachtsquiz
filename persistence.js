const fs = require('node:fs');
const path = require('node:path');

function loadGameState(filePath) {
  let contents;
  try {
    contents = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }

  let state;
  try {
    state = JSON.parse(contents);
  } catch (error) {
    throw new Error(`Spielstand in ${filePath} ist kein gültiges JSON.`, { cause: error });
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error(`Spielstand in ${filePath} muss ein JSON-Objekt enthalten.`);
  }
  if (Array.isArray(state.players)) {
    state.players = state.players.map((player) => ({ ...player, connected: false }));
  }
  return state;
}

function saveGameState(filePath, state) {
  const resolvedPath = path.resolve(filePath);
  const temporaryPath = `${resolvedPath}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  try {
    fs.writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    });
    fs.renameSync(temporaryPath, resolvedPath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
  }
}

module.exports = { loadGameState, saveGameState };
