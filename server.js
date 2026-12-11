const express = require('express');
const http = require('node:http');
const { Server } = require('socket.io');
const config = require('./config');
const { createGame, loadQuestions } = require('./game');
const { registerSockets } = require('./sockets');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const questions = loadQuestions(config.QUESTIONS_PATH);
const game = createGame(questions);

app.use(express.static('public'));
app.get('/', (_request, response) => response.sendFile(`${__dirname}/public/index.html`));
app.get('/screen', (_request, response) => response.sendFile(`${__dirname}/public/screen.html`));
app.get('/mod', (request, response) => {
  if (request.query.key !== config.MOD_KEY) return response.status(403).send('Zugriff verweigert');
  response.sendFile(`${__dirname}/public/mod.html`);
});

registerSockets(io, game, config.MOD_KEY);
server.listen(config.PORT, config.HOST, () => {
  console.log(`Weihnachtsquiz läuft auf http://localhost:${config.PORT}`);
});

module.exports = { app, server, io, game };
