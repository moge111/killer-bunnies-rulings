// Accuracy check without an API key.
//   node tools/test.mjs write <dir>   writes one prompt file per case (the exact prompt the relay sends)
//   node tools/test.mjs score <dir>   reads <dir>/N.answer.txt files and scores them with the relay's own parser and quote checker
import fs from 'fs'; import path from 'path'; import Judge from '../relay/engine.js';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..'), read = f => JSON.parse(fs.readFileSync(path.join(root, f)));
const [cards, rules] = [read('data/cards.json'), read('data/rules.json')];
const blind = Judge.load(cards, rules, { noFanTables: true }), full = Judge.load(cards, rules);

const table = rules.find(r => r.f).x.split('\n').map(l => l.match(/^(.*): affects a Halo'd bunny\? (Yes|No).*?Affects the Holographic Bunny\? (Yes|No)/)).filter(Boolean);
const pairs = table.flatMap(m => [['a bunny that has The Heavenly Halo', m[2]], ['the Holographic Bunny', m[3]]].map(([who, want]) => ({ q: `Can ${m[1]} affect (kill, abduct, move, take or otherwise change) ${who}?`, want, judge: blind })));
const cases = [...pairs.filter(c => c.want === 'Yes').filter((_, i) => i % 3 === 0), ...pairs.filter(c => c.want === 'No').filter((_, i) => i % 9 === 0), ...read('tools/scenarios.json').map(c => ({ ...c, judge: full }))];

const [, , mode, dir] = process.argv;
if (mode === 'write') {
  fs.mkdirSync(dir, { recursive: true });
  cases.forEach((c, i) => fs.writeFileSync(path.join(dir, `${i}.prompt.txt`), c.judge.prompt(c.q, c.judge.detect(c.q))));
  console.log(cases.length, 'prompts,', cases.filter(c => c.want).length, 'with an answer key');
} else {
  let right = 0, keyed = 0;
  cases.forEach((c, i) => {
    const file = path.join(dir, `${i}.answer.txt`); if (!fs.existsSync(file)) return console.log(`\n#${i} no answer`);
    const a = c.judge.parse(fs.readFileSync(file, 'utf8')); if (!a) return console.log(`\n#${i} could not parse`);
    const said = a.ruling.match(/^(Yes|No)\b/i)?.[1]; let mark = '--';
    if (c.want) { keyed++; const ok = said?.toLowerCase() === c.want.toLowerCase(); right += ok; mark = ok ? 'ok' : 'DIFFERS, key says ' + c.want; }
    if (mark === 'ok') return console.log(`#${i} ok [${c.judge.basis(a)}, ${a.quotes.length} quotes, ${a.dropped} dropped] ${c.q.slice(0, 80)} -> ${said}`);
    console.log(`\n#${i} ${mark} [says ${a.claimed}, shown as ${c.judge.basis(a)}, dropped ${a.dropped}]\nQ: ${c.q}\nRULING: ${a.ruling}\nWHY: ${a.why.join(' / ')}\nQUOTES: ${a.quotes.map(q => `${q.doc.id} ${q.doc.deck}, ${q.doc.title}: "${q.text}"`).join('\n        ')}\nUNSURE: ${a.unsure || '-'}${c.expect ? '\nEXPECT: ' + c.expect : ''}`);
  });
  console.log(`\n${right}/${keyed} agree with the answer key`);
}
