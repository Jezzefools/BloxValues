
'use strict';

const { fruitEmoji } = require('./format');

const emojis = new Map();

function emojiName(name) {
  return 'bf_' + String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
}

async function syncFruitEmojis(client, items) {
  const route = `/applications/${client.application.id}/emojis`;

  try {
    const result = await client.rest.get(route);

    for (const emoji of result.items ?? []) {
      emojis.set(emoji.name, emoji.id);
    }
  } catch (error) {
    console.error('[emojis] Could not load:', error.message);
    return;
  }

  for (const item of items) {
    const name = emojiName(item.name);

    if (emojis.has(name) || !item.image) continue;

    const urls = String(item.image)
      .split(',')
      .map(url => url.trim());

    for (const url of urls) {
      try {
        if (!url.startsWith('https://')) continue;

        const response = await fetch(url, {
          signal: AbortSignal.timeout(10000),
        });

        if (!response.ok) continue;

        const type = response.headers
          .get('content-type')?.split(';')[0];

        if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(type)) {
          continue;
        }

        const buffer = Buffer.from(
          await response.arrayBuffer()
        );

        if (buffer.length > 256 * 1024) continue;

        const emoji = await client.rest.post(route, {
          body: {
            name,
            image: `data:${type};base64,${buffer.toString('base64')}`,
          },
        });

        emojis.set(name, emoji.id);

        console.log(`[emojis] Created ${name}`);
        break;
      } catch (error) {
        console.warn(`[emojis] ${name}: ${error.message}`);
      }
    }
  }
}

function getFruitEmoji(name) {
  const key = emojiName(name);
  const id = emojis.get(key);

  return id ? `<:${key}:${id}>` : fruitEmoji(name);
}

module.exports = {
  syncFruitEmojis,
  getFruitEmoji,
};
