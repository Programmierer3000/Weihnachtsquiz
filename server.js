const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const config = require('./config');
const { createGame, loadQuestions } = require('./game');
const { registerSockets } = require('./sockets');
const { loadGameState, saveGameState } = require('./persistence');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server);
const questions = loadQuestions(config.QUESTIONS_PATH, config.IMAGE_MEDIA_PATH);
const game = createGame(questions, loadGameState(config.STATE_PATH));

app.use(express.static('public'));
app.get('/', (_request, response) => response.sendFile(`${__dirname}/public/index.html`));
app.get('/screen', (_request, response) => response.sendFile(`${__dirname}/public/screen.html`));
app.get('/api/join-qr', async (request, response, next) => {
  try {
    const joinUrl = new URL('/', `${request.protocol}://${request.get('host')}`).toString();
    const qrCode = await QRCode.toDataURL(joinUrl, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 180
    });
    response.set('Cache-Control', 'no-store').json({ joinUrl, qrCode });
  } catch (error) {
    next(error);
  }
});
app.get('/mod', (request, response) => {
  if (request.query.key !== config.MOD_KEY) return response.status(403).send('Zugriff verweigert');
  response.sendFile(`${__dirname}/public/mod.html`);
});

registerSockets(io, game, config.MOD_KEY, (state) => saveGameState(config.STATE_PATH, state));
server.listen(config.PORT, config.HOST, () => {
  console.log(`Weihnachtsquiz läuft auf http://localhost:${config.PORT}`);
});

module.exports = { app, server, io, game };
