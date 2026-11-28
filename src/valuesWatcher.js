
'use strict';

const { EmbedBuilder } = require('discord.js');
const api = require('./api');
const { compactValue, demandLabel } = require('./format');
const {
  syncFruitEmojis,
  getFruitEmoji,
} = require('./fruitEmojis');

const PREFIX = 'TOON-VALUES • Live market • Page ';
const COLOR = 0x713CFF;
const LEGEND = '**Fruit = Trade Value | Demand**\n\n';
const INTERVAL = 30 * 60 * 1000;

function buildMarketEmbeds(items, type) {
  const permanent = type === 'permanent';

  const sorted = items
    .filter(item =>
      item.value?.[type] != null &&
      Number(item.value[type]) > 0
    )
    .sort((a, b) =>
      Number(b.value[type]) - Number(a.value[type])
    );

  const lines = sorted.map(item => {
    const emoji = getFruitEmoji(item.name);
    const value = compactValue(item.value[type]);
    const demand = demandLabel(item.demand?.[type]);

    return `${emoji} **${item.name} = ${value} | ${demand}**`;
  });

  const descriptions = [];
  let current = '';

  for (const line of lines) {
    if (LEGEND.length + current.length + line.length + 1 > 4096) {
      descriptions.push(current);
      current = '';
    }

    current += (current ? '\n' : '') + line;
  }

  if (current) descriptions.push(current);

  return descriptions.map(description =>
    new EmbedBuilder()
      .setAuthor({ name: 'TOON PARADISE' })
      .setTitle(
        permanent
          ? 'Blox Fruits · Permanent Values'
          : 'Blox Fruits · Physical Values'
      )
      .setColor(COLOR)
      .setDescription(LEGEND + description)
      .setTimestamp()
  );
}

function startValuesWatcher(client, ctx) {
  const id = ctx.config.valuesChannelId;
  if (!id) return;

  let running = false;

  async function refresh() {
    if (running) return;
    running = true;

    try {
      const all = await api.fetchValues({ force: true });

      const items = all.filter(
        item => item.category === 'Fruits'
      );

      if (!items.length) {
        throw new Error('No fruits returned');
      }

      const channel = await client.channels.fetch(id);

      if (
        !channel?.isTextBased() ||
        !channel.messages ||
        !channel.send
      ) {
        throw new Error('Invalid values channel');
      }

      await syncFruitEmojis(client, items);

      const embeds = [
        ...buildMarketEmbeds(items, 'regular'),
        ...buildMarketEmbeds(items, 'permanent'),
      ];

      if (!embeds.length) {
        throw new Error('No valid market values');
      }

      const pages = embeds.length;

      embeds.forEach((embed, index) => {
        embed.setFooter({
          text: `${PREFIX}${index + 1}/${pages} • bloxfruitsvalues.com`,
        });
      });

      const existing = new Map();
      const duplicates = [];
      let before;

      while (true) {
        const batch = await channel.messages.fetch({
          limit: 100,
          ...(before ? { before } : {}),
        });

        for (const msg of batch.values()) {
          const footer = msg.embeds[0]?.footer?.text;

          if (
            msg.author.id !== client.user.id ||
            !footer?.startsWith(PREFIX)
          ) continue;

          const page = Number.parseInt(
            footer.slice(PREFIX.length), 10
          );

          if (!Number.isInteger(page) || page < 1) {
            continue;
          }

          if (existing.has(page)) {
            duplicates.push(msg);
          } else {
            existing.set(page, msg);
          }
        }

        if (batch.size < 100) break;
        before = batch.last().id;
      }

      for (let i = 0; i < pages; i++) {
        const payload = {
          embeds: [embeds[i]],
          allowedMentions: { parse: [] },
        };

        const msg = existing.get(i + 1);

        if (msg) {
          await msg.edit(payload);
        } else {
          await channel.send(payload);
        }
      }

      for (const [page, msg] of existing) {
        if (page > pages) await msg.delete();
      }

      for (const msg of duplicates) {
        await msg.delete();
      }

      console.log(
        `[values] refreshed ${items.length} fruits across ${pages} embeds`
      );

    } catch (error) {
      console.error(
        `[values] refresh failed: ${error.message}`
      );
    } finally {
      running = false;
    }
  }

  void refresh();
  setInterval(refresh, INTERVAL);
}

module.exports = { startValuesWatcher };

