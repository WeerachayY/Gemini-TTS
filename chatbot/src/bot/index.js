'use strict';
// HTTPS endpoint Azure Bot Service / Teams calls at /api/messages.
// Run: npm run bot
const restify = require('restify');
const { CloudAdapter, ConfigurationBotFrameworkAuthentication } = require('botbuilder');
const config = require('../config');
const { TeamsRagBot } = require('./teamsBot');

const botFrameworkAuth = new ConfigurationBotFrameworkAuthentication({
  MicrosoftAppType: config.bot.appType,
  MicrosoftAppId: config.bot.appId,
  MicrosoftAppPassword: config.bot.appPassword,
  MicrosoftAppTenantId: config.bot.appTenantId,
});

const adapter = new CloudAdapter(botFrameworkAuth);
adapter.onTurnError = async (context, error) => {
  console.error('[onTurnError]', error);
  await context.sendActivity('The bot hit an error.');
};

const bot = new TeamsRagBot();

const server = restify.createServer();
server.use(restify.plugins.bodyParser());

server.post('/api/messages', async (req, res) => {
  await adapter.process(req, res, (context) => bot.run(context));
});

server.get('/healthz', (req, res, next) => {
  res.send(200, 'ok');
  next();
});

server.listen(config.bot.port, () => {
  console.log(`Bot listening on http://localhost:${config.bot.port}`);
  console.log('Set your Azure Bot messaging endpoint to <public-url>/api/messages');
});
