// Sale Scout lookup helper: a Cloudflare Worker.
// It keeps your Claude API key private and only answers two questions:
// what these stores charge for a product, and which stores are near a ZIP code.
// Settings (Worker > Settings > Variables and Secrets):
//   ANTHROPIC_API_KEY  (Secret, required)  your key from console.anthropic.com
//   APP_PASSCODE       (Secret, required)  a passcode you also type into the app
//   ALLOWED_ORIGIN     (Text, optional)    e.g. https://davecass.github.io
//   MODEL              (Text, optional)    a different Claude model
const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const lines = (v, count) => (Array.isArray(v) ? v : []).slice(0, count).map(x => line(x, 200)).filter(Boolean);

function promptFor(b) {
  if (b.task === 'prices') {
    const name = line(b.name, 120), size = line(b.size, 120), stores = lines(b.stores, 15);
    if (!name || !stores.length) return null;
    const today = /^\d{4}-\d{2}-\d{2}$/.test(b.today) ? b.today : new Date().toISOString().slice(0, 10);
    return `Today is ${today}. Search the web for the current price and any sale on this exact product at each store below. Look at the stores' own product pages and this week's store ads; an ad may list the product in the fine print under another brand.
Product: ${name}${size ? ' (' + size + ')' : ''}
Stores:
${stores.join('\n')}
Rules: only report a price you saw in the search results for that store and this exact product line. Never guess, and leave the store out if you found no price. Ignore sales that have already ended. "each" is the price of ONE item after any multi-buy deal, so buy one get one free at $6.00 is 3.00 with qty 2, and an $8.00 two-pack is 4.00 with qty 2.
Reply with only a JSON array, [] if nothing was found: {"store":"name exactly as listed before the first comma","each":number,"qty":how many you must buy,"deal":"under 60 characters, such as $6.19, buy one get one free","onSale":true or false,"ends":"YYYY-MM-DD or empty if not stated","note":"under 60 characters: a condition such as a loyalty card, or that the price is undated; else empty","url":"page where you saw it"}`;
  }
  if (b.task === 'stores') {
    const zip = String(b.zip || ''), radius = Math.min(25, Math.max(1, Number(b.radius) || 10)), have = lines(b.have, 60);
    if (!/^\d{5}$/.test(zip)) return null;
    return `Search the web for currently open grocery stores, supermarkets, big box stores that sell groceries, warehouse clubs, drugstores and dollar stores within ${radius} miles of US ZIP code ${zip}. Cover many different chains, not many branches of one. Only include a store whose street address you found in the search results; never guess an address.${have.length ? '\nThese are already known, so leave them out:\n' + have.join('\n') : ''}
Reply with only a JSON array of up to 30 objects: {"chain":"plain brand name, such as Walmart","name":"branch or shopping center name, or empty","address":"street, city, state ZIP","miles":approximate straight-line miles from the center of ZIP ${zip} as a number}. Use [] if you find none.`;
  }
  return null;
}

async function lookUp(prompt, env) {
  const messages = [{ role: 'user', content: prompt }];
  let j;
  for (let turn = 0; turn < 4; turn++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: env.MODEL || 'claude-sonnet-5-6',
        max_tokens: 6000,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 8 }],
        messages
      })
    });
    j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j?.error?.message || `Claude API error (${r.status}).` };
    if (j.stop_reason !== 'pause_turn') break; // a long search can ask to be continued
    messages.push({ role: 'assistant', content: j.content });
  }
  const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  // The answer is the last JSON array in the text.
  for (let s = text.indexOf('['), e = text.lastIndexOf(']'); s >= 0 && s < e; s = text.indexOf('[', s + 1)) {
    try { const data = JSON.parse(text.slice(s, e + 1)); if (Array.isArray(data)) return { ok: true, data }; } catch {}
  }
  return { error: 'Could not read the result. Try again.' };
}

export default {
  async fetch(request, env, ctx) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'content-type, x-app-key',
      'Access-Control-Max-Age': '86400'
    };
    const reply = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, 'content-type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST') return reply({ error: 'The Sale Scout helper is running. Use the app to connect.' }, 405);
    if (!env.APP_PASSCODE) return reply({ error: 'APP_PASSCODE is not set on the Worker.' }, 500);
    if (request.headers.get('x-app-key') !== env.APP_PASSCODE) return reply({ error: 'Wrong passcode.' }, 401);
    if (!env.ANTHROPIC_API_KEY) return reply({ error: 'ANTHROPIC_API_KEY is not set on the Worker.' }, 500);

    let body;
    try { body = await request.json(); } catch { return reply({ error: 'Bad request.' }, 400); }
    if (body?.ping) return reply({ ok: true });
    const prompt = promptFor(body || {});
    if (!prompt) return reply({ error: 'Something is missing from the request.' }, 400);

    // A search can take over a minute. Spaces keep the connection open until the answer is ready.
    const { readable, writable } = new TransformStream();
    const out = writable.getWriter(), enc = new TextEncoder();
    const beat = setInterval(() => out.write(enc.encode(' ')).catch(() => {}), 8000);
    ctx.waitUntil((async () => {
      let result;
      try { result = await lookUp(prompt, env); } catch { result = { error: 'The search did not finish. Try again.' }; }
      clearInterval(beat);
      try { await out.write(enc.encode(JSON.stringify(result))); await out.close(); } catch {}
    })());
    return new Response(readable, { headers: { ...cors, 'content-type': 'application/json' } });
  }
};
