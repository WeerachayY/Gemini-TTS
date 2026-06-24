'use strict';
// Teams bot logic built on the Bot Framework SDK (no Copilot Studio).
const { ActivityHandler, MessageFactory } = require('botbuilder');
const { answerQuestion } = require('../rag/answer');

class TeamsRagBot extends ActivityHandler {
  constructor() {
    super();

    this.onMessage(async (context, next) => {
      const question = (context.activity.text || '').trim();
      if (!question) {
        await context.sendActivity('Ask me a question about the knowledge base.');
        await next();
        return;
      }

      // Show a typing indicator while we run RAG.
      await context.sendActivity({ type: 'typing' });

      try {
        const { answer, sources } = await answerQuestion(question);
        let reply = answer;
        if (sources.length) {
          reply +=
            '\n\n**Sources**\n' +
            sources.map((s) => `- [${s.title}](${s.url})`).join('\n');
        }
        await context.sendActivity(MessageFactory.text(reply, reply));
      } catch (err) {
        console.error(err);
        await context.sendActivity('Sorry, something went wrong answering that.');
      }
      await next();
    });

    this.onMembersAdded(async (context, next) => {
      for (const member of context.activity.membersAdded) {
        if (member.id !== context.activity.recipient.id) {
          await context.sendActivity(
            "Hi! I'm your SharePoint knowledge assistant. Ask me anything about the documented knowledge base."
          );
        }
      }
      await next();
    });
  }
}

module.exports = { TeamsRagBot };
