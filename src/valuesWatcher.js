'use strict';
const api = require('./api');
const { sortItems, buildPageEmbed, PAGE_SIZE } = require('./commands/values');
const PREFIX = 'TOON-VALUES • Live market • Page ';
function startValuesWatcher(client, ctx) {
  const id = ctx.config.valuesChannelId;
  if (!id) return;
  let running = false;
  async function refresh() {
    if (running) return;
    running = true;
    try {
      const all = await api.fetchValues({ force: true });
      const items = sortItems(all.filter(i => i.category === 'Fruits'));
      if (!items.length) throw new Error('No fruits returned; keeping existing values');
      const channel = await client.channels.fetch(id);
      if (!channel?.isTextBased() || !channel.messages || !channel.send) throw new Error('Invalid values channel');
      const pages = Math.ceil(items.length / PAGE_SIZE);
      const embeds = Array.from({length: pages}, (_, page) => buildPageEmbed('Fruits', items, page, ctx.config.embedColor)
        .setTitle('TOON PARADISE | LIVE VALUES')
        .setFooter({text: `${PREFIX}${page + 1}/${pages} • ${items.length} fruits • bloxfruitsvalues.com`}));
      const existing = new Map();
      const duplicates = [];
      let before;
      // Scan history so restarts reuse the same posts even without a volume.
      while (true) {
        const batch = await channel.messages.fetch({limit: 100, ...(before ? {before} : {})});
        for (const msg of batch.values()) {
          const footer = msg.embeds[0]?.footer?.text;
          if (msg.author.id !== client.user.id || !footer?.startsWith(PREFIX)) continue;
          const page = Number.parseInt(footer.slice(PREFIX.length), 10);
          if (!Number.isInteger(page) || page < 1) continue;
          if (existing.has(page)) duplicates.push(msg); else existing.set(page, msg);
        }
        if (batch.size < 100) break;
        before = batch.last().id;
      }
      for (let i = 0; i < pages; i++) {
        const payload = {embeds: [embeds[i]], allowedMentions: {parse: []}};
        const msg = existing.get(i + 1);
        if (msg) await msg.edit(payload); else await channel.send(payload);
      }
      for (const [page, msg] of existing) if (page > pages) await msg.delete();
      for (const msg of duplicates) await msg.delete();
      console.log(`[values] refreshed ${items.length} fruits across ${pages} pages`);
    } catch (error) {
      console.error(`[values] refresh failed: ${error.message}`);
    } finally { running = false; }
  }
  void refresh();
  setInterval(refresh, 30 * 60 * 1000);
}
module.exports = { startValuesWatcher };
