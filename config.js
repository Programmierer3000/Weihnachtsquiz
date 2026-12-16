const path = require('node:path');

module.exports = {
  PORT: Number(process.env.PORT) || 3000,
  MOD_KEY: process.env.MOD_KEY || 'weihnachten',
  HOST: process.env.HOST || '0.0.0.0',
  QUESTIONS_PATH: path.join(__dirname, 'data', 'questions.json'),
  IMAGE_MEDIA_PATH: path.join(__dirname, 'public', 'media'),
  STATE_PATH: process.env.STATE_PATH
    ? path.resolve(process.env.STATE_PATH)
    : path.join(__dirname, 'data', 'game-state.json')
};
