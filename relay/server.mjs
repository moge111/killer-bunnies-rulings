// Answers questions from the GitHub Pages site. Keeps the Claude key and the rules text off the public page.
import fs from 'fs';
import http from 'http';
import path from 'path';
import { timingSafeEqual } from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import Judge from './engine.js';

const here = import.meta.dirname;
const read = file => JSON.parse(fs.readFileSync(path.join(here, file), 'utf8'));
const config = read('config.json');
const judge = Judge.load(read('../data/cards.json'), read('../data/rules.json'));
const keyFile = path.join(here, 'anthropic.key');
const PRICE = { input_tokens: 4, cache_creation_input_tokens: 5, cache_read_input_tokens: 0.2, output_tokens: 20 };
const MAX_BODY = 60_000, MAX_TURNS = 8;

const usageFile = path.join(here, 'usage.json');
let usage = fs.existsSync(usageFile) ? JSON.parse(fs.readFileSync(usageFile, 'utf8')) : { day: '', questions: 0, dollars: 0 };
const today = () => new Date().toLocaleDateString('en-CA');
function count(questions, dollars) {
  if (usage.day !== today()) usage = { day: today(), questions: 0, dollars: 0 };
  usage.questions += questions; usage.dollars += dollars;
  fs.writeFileSync(usageFile, JSON.stringify(usage));
}

const codeMatches = code => { const a = Buffer.from(String(code)), b = Buffer.from(config.code); return a.length === b.length && timingSafeEqual(a, b); };

class Trouble extends Error { constructor(code) { super(code); this.code = code; } }

function troubleFor(error) {
  if (error instanceof Trouble) return error.code;
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return 'key';
  if (error instanceof Anthropic.RateLimitError) return 'busy';
  if (error instanceof Anthropic.BadRequestError && /credit balance/i.test(error.message)) return 'credit';
  if (error instanceof Anthropic.InternalServerError) return 'busy';
  return 'failed';
}

function readQuestion(body) {
  const { code, question, turns = [] } = JSON.parse(body);
  if (!codeMatches(code)) throw new Trouble('code');
  const text = v => typeof v === 'string' && v.trim();
  if (!text(question) || question.length > 2000 || !Array.isArray(turns) || turns.length > MAX_TURNS || !turns.every(t => text(t?.q) && text(t?.raw))) throw new Trouble('failed');
  return { question, turns };
}

function messagesFor(question, turns, ids) {
  const messages = [{ role: 'user', content: judge.prompt(turns[0]?.q ?? question, ids) }];
  turns.forEach((t, i) => { if (i) messages.push({ role: 'user', content: t.q }); messages.push({ role: 'assistant', content: t.raw }); });
  if (turns.length) messages.push({ role: 'user', content: `${question}\n\n(Reconsider with this in mind. Change the ruling if they are right, keep it if they are not. Reply in the same exact format.)` });
  return messages;
}

async function rule({ question, turns }, send, signal) {
  const key = process.env.ANTHROPIC_API_KEY || (fs.existsSync(keyFile) && fs.readFileSync(keyFile, 'utf8').trim());
  if (!key) throw new Trouble('key');
  if (usage.day === today() && usage.questions >= config.questionsPerDay) throw new Trouble('limit');
  count(1, 0);

  const ids = judge.detect([...turns.map(t => t.q), question].join('\n'));
  send({ found: [...new Set(ids.map(i => judge.cards[i].n))] });

  const client = new Anthropic({ apiKey: key, baseURL: process.env.ANTHROPIC_BASE_URL });
  const tools = judge.tools(what => send({ status: 'Looking up ' + what }))
    .map(t => betaTool({ name: t.name, description: t.description, inputSchema: t.inputSchema, run: input => t.execute(input) }));
  const runner = client.beta.messages.toolRunner({
    model: 'claude-opus-5-6', max_tokens: 32000, max_iterations: 6, stream: true,
    output_config: { effort: 'high' }, cache_control: { type: 'ephemeral' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    tools, messages: messagesFor(question, turns, ids),
  }, { signal });

  let raw = '';
  for await (const stream of runner) {
    raw = '';
    for await (const event of stream) {
      if (event.type !== 'content_block_delta' || event.delta.type !== 'text_delta') continue;
      raw += event.delta.text;
      const partial = raw.match(/RULING:\s*([^\n]*)/);
      if (partial) send({ partial: partial[1] });
    }
    const message = await stream.finalMessage();
    count(0, Object.entries(PRICE).reduce((sum, [kind, price]) => sum + (message.usage[kind] || 0) * price / 1e6, 0));
    if (message.stop_reason !== 'tool_use' && message.stop_reason !== 'end_turn') throw new Trouble('failed');
  }

  const answer = judge.parse(raw);
  if (!answer) throw new Trouble('failed');
  send({
    raw, basis: judge.basis(answer), ruling: answer.ruling, why: answer.why, unsure: answer.unsure,
    quotes: answer.quotes.map(({ text, doc }) => ({ text, kind: doc.kind, deck: doc.deck, title: doc.title, url: doc.url })),
    cards: ids.map(i => ({ name: judge.cards[i].n, deck: judge.cards[i].d, wiki: judge.cards[i].w, official: judge.official(i).map(d => ({ deck: d.deck, url: d.url })) })),
  });
}

http.createServer(async (req, res) => {
  const origin = config.origins.includes(req.headers.origin) ? req.headers.origin : null;
  if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') return res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' }).end();
  if (req.method === 'GET' && req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(here, '../docs/index.html')));
  if (req.method !== 'POST' || !origin) return res.writeHead(404).end();

  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const send = event => { if (!res.writableEnded && !stop.signal.aborted) res.write(JSON.stringify(event) + '\n'); };
  try {
    let body = '';
    for await (const chunk of req) { body += chunk; if (body.length > MAX_BODY) throw new Trouble('failed'); }
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    await rule(readQuestion(body), send, stop.signal);
  } catch (error) {
    if (!stop.signal.aborted) console.error(new Date().toISOString(), error.name, error.message);
    if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
    send({ trouble: troubleFor(error) });
  }
  res.end();
}).listen(config.port, '127.0.0.1', () => console.log('Bunny judge relay on port ' + config.port));
