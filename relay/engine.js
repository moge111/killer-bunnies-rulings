// Finds the cards and rules a question is about, builds the prompt, and checks the answer's quotes.
const Judge = (() => {
  const norm = s => String(s).toLowerCase().replace(/['’‘`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const STOP = new Set('a an the and or of to in on at is it its my your his her their our i you he she they we me him them if then that this these those do does did can could may might will would should be been am are was were has have had with without for from by as but not no so what when who which how why where there than into out up down any all each every one two use used using play played player players card cards bunny bunnies game turn turns happens happen get gets got still same other another already also just only before after while during again now both between because under over does doesnt dont cant wont put puts take takes make give gives'.split(' '));
  // Names too ordinary to treat as "you mentioned this card".
  const PLAIN = new Set('bunny carrot carrots run special color colour player round turn target holding discard relative opponent immediately water cabbage milk radish card types weapon dice die shop defense pawn rank exchange draw pile discard pile bunny circle play immediately very special super starter card feed the bunny feeding adjacent aggressive live bunny gender planet bunny modifier modifier bunnies weapons weapon level top run bottom run pink box carrot supply dolla money kaballa dolla saved hand market psi phi theta omega sigma double single triple run through re roll reroll magic carrot triplet triplets terrible misfortune roaming red run color stop free yellow blue green orange violet red pink brown white black six seven'.split(' '));
  ['card types', 'discard pile', 'draw pile', 'bunny circle', 'play immediately', 'very special', 'starter card', 'feed the bunny', 'live bunny', 'bunny modifier', 'weapon level', 'top run', 'bottom run', 'pink box', 'kaballa dolla', 'run through', 're roll', 'magic carrot', 'roaming red run', 'carrot supply'].forEach(x => PLAIN.add(x));

  ['matches', 'relative', 'gender', 'numeral'].forEach(x => PLAIN.add(x));
  const NICKNAMES = { halo: 'the heavenly halo', haloed: 'the heavenly halo', halod: 'the heavenly halo', holo: 'holographic bunny', tm: 'terrible misfortune', horseshoe: 'lucky horseshoe', horseshoes: 'lucky horseshoe', clovers: 'lucky clover', wings: 'angel wings', winged: 'angel wings', 'black hole': 'miniature black hole', kojak: 'low jack kojak', aliens: 'beyea aliens', abducted: 'abduction', abduct: 'abduction', cloned: 'cloning', clone: 'cloning', defense: 'defense', starve: 'feeding', starves: 'feeding' };

  const CORE = {
    'Quest Blue/Yellow': ['PLAY IMMEDIATELY CARDS', 'RUN CARDS', 'SPECIAL CARDS', 'VERY SPECIAL CARDS', 'A TURN, A ROUND', 'ADJACENT', 'AGGRESSIVE CARDS', 'BUNNY TRIPLETS', 'MODIFIER CARDS', 'ORDER OF OPERATIONS', 'ROAMING RED RUN CARDS', 'FEED THE BUNNY', 'WEAPONS', 'LUCKY CLOVER CARDS', 'RULE #2', 'RULE #5'],
    'Quest Red': ['RE-ROLL RULES'],
    'Pink Circle clarification': null,
  };

  function load(cards, rules, options = {}) {
    if (options.noFanTables) rules = rules.filter(r => !r.f);
    const docs = [
      ...rules.map(r => ({ id: 'R' + r.id, kind: r.f ? 'fan' : 'official', title: r.h, deck: r.d, text: r.x, url: r.u })),
      ...cards.map((c, i) => ({ id: 'C' + i, kind: 'wiki', title: c.n, deck: c.d, text: c.x, url: c.w, card: c })),
    ];
    const byId = new Map(docs.map(d => [d.id, d]));

    const index = new Map(), lengths = new Map();
    for (const d of docs) {
      const words = norm(d.title + ' ' + d.title + ' ' + d.text).split(' ');
      lengths.set(d.id, words.length);
      for (const w of words) if (!STOP.has(w)) {
        let posts = index.get(w); if (!posts) index.set(w, posts = new Map());
        posts.set(d.id, (posts.get(d.id) || 0) + 1);
      }
    }
    const average = docs.reduce((n, d) => n + lengths.get(d.id), 0) / docs.length;
    const rarity = w => { const n = index.get(w)?.size || 0; return Math.log(1 + (docs.length - n + .5) / (n + .5)); };

    function search(query, { limit = 8, only } = {}) {
      const scores = new Map();
      for (const w of new Set(norm(query).split(' '))) {
        const variants = [w, w + 's', w.replace(/s$/, ''), w.replace(/ing$|ed$/, '')];
        for (const v of new Set(variants)) for (const [id, n] of index.get(v) || []) {
          if (only && byId.get(id).kind !== only) continue;
          const s = rarity(v) * n * 2.2 / (n + 1.2 * (.4 + .6 * lengths.get(id) / average));
          scores.set(id, (scores.get(id) || 0) + s * (v === w ? 1 : .6));
        }
      }
      return [...scores].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => byId.get(id));
    }

    const names = new Map(); // phrase -> card indexes
    const addName = (phrase, i) => {
      if (!phrase || PLAIN.has(phrase) || phrase.length < 3 || /^\d+$/.test(phrase)) return;
      let list = names.get(phrase); if (!list) names.set(phrase, list = []);
      if (!list.includes(i)) list.push(i);
    };
    const wordOwners = new Map();
    cards.forEach((c, i) => {
      const forms = new Set([norm(c.n), ...(c.s || [])]);
      for (const raw of [c.n]) forms.add(norm(raw.replace(/\(.*?\)/g, ''))).add(norm(raw.split(/ [–-] /)[0]));
      for (const f of [...forms]) if (f.includes('bunny modifier')) { const [kind, level] = f.split(/ ?bunny modifier ?/); if (kind && level) forms.add(`${kind} ${level}`).add(`${level} ${kind}`); }
      for (const f of forms) {
        addName(f, i); addName(f.replace(/^(the|a|an) /, ''), i);
        const compact = f.replace(/ /g, ''); if (compact !== f && compact.length > 4) addName(compact, i);
      }
      if (c.d !== 'Concept') for (const w of new Set(norm(c.n.replace(/\(.*?\)/g, '')).split(' ')))
        if (w.length > 3 && !STOP.has(w) && !PLAIN.has(w)) (wordOwners.get(w) || wordOwners.set(w, new Set()).get(w)).add(i);
    });
    for (const [nick, full] of Object.entries(NICKNAMES)) if (names.has(full)) names.set(nick, names.get(full));
    const phrases = [...names.keys()];
    const longest = Math.max(...phrases.map(p => p.split(' ').length));

    function distance(a, b, max) {
      if (Math.abs(a.length - b.length) > max) return max + 1;
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const row = [i]; let best = i;
        for (let j = 1; j <= b.length; j++) {
          row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
          if (row[j] < best) best = row[j];
        }
        if (best > max) return max + 1;
        prev = row;
      }
      return prev[b.length];
    }

    // Same-named printings collapse to the ones with the most to say.
    const choose = list => [...list].sort((a, b) => (cards[a].d === 'Concept') - (cards[b].d === 'Concept') || (cards[b].x.length - cards[a].x.length)).slice(0, 2);

    function detect(text) {
      const words = norm(text).split(' ').filter(Boolean), taken = words.map(() => false), found = new Map();
      const hit = (i, n, phrase, list) => {
        for (let k = i; k < i + n; k++) taken[k] = true;
        for (const c of choose(list)) if (!found.has(c)) found.set(c, phrase);
      };
      for (let n = Math.min(longest, words.length); n >= 1; n--)
        for (let i = 0; i + n <= words.length; i++) {
          if (taken.slice(i, i + n).some(Boolean)) continue;
          const phrase = words.slice(i, i + n).join(' ');
          const list = names.get(phrase) || names.get(phrase.replace(/s$/, ''));
          if (list && !STOP.has(phrase)) hit(i, n, phrase, list);
        }
      for (let n = Math.min(5, words.length); n >= 1; n--)
        for (let i = 0; i + n <= words.length; i++) {
          if (taken.slice(i, i + n).some(Boolean) || STOP.has(words[i]) || STOP.has(words[i + n - 1])) continue;
          const phrase = words.slice(i, i + n).join(' ');
          if (phrase.length < 6 || (n === 1 && (index.get(phrase)?.size || 0) > 2)) continue;
          const max = phrase.length > 9 ? 2 : 1; let best = null, score = max + 1;
          for (const p of phrases) if (p[0] === phrase[0]) { const d = distance(phrase, p, max); if (d < score) { score = d; best = p; } }
          if (best) hit(i, n, best, names.get(best));
        }
      words.forEach((w, i) => {
        if (taken[i]) return;
        const owners = wordOwners.get(w) || wordOwners.get(w.replace(/s$/, ''));
        if (owners && owners.size <= 4 && !common(w)) hit(i, 1, w, [...owners]);
      });
      return [...found.keys()];
    }
    const common = w => (index.get(w)?.size || 0) > 15;

    const official = i => (cards[i].o || []).map(id => byId.get('R' + id)).filter(Boolean);

    // Lines anywhere in the sources that mention the given cards, best first.
    function mentions(picked) {
      const own = new Set(picked.flatMap(i => ['C' + i, ...official(i).map(d => d.id)]));
      const keys = picked.filter(i => cards[i].d !== 'Concept').map(i => [...names].filter(([, list]) => list.includes(i)).map(([p]) => p).filter(p => p.length > 3 && !PLAIN.has(p)));
      const out = [];
      for (const d of docs) if (!own.has(d.id)) for (const line of d.text.split('\n')) {
        const n = ' ' + norm(line) + ' ', count = keys.filter(k => k.some(p => n.includes(' ' + p + ' ') || n.includes(' ' + p + 's '))).length;
        if (count) out.push({ doc: d, line, score: count * 10 + (d.kind === 'official' ? 4 : d.kind === 'fan' ? 3 : 0) - line.length / 400 });
      }
      return out.sort((a, b) => b.score - a.score);
    }

    function describe(i, max = 6000) {
      const c = cards[i];
      const facts = [c.t && 'type: ' + c.t, c.k && 'kind: ' + c.k, c.l && 'weapon level: ' + c.l, c.a === true && 'Aggressive (pink box: needs a bunny in play)', c.a === false && 'not Aggressive', c.c && 'card number (CIN) ' + c.c.join(', ')].filter(Boolean).join('; ');
      const body = c.x ? c.x.slice(0, max) : official(i).length ? '(No fan wiki text. Go by the OFFICIAL entry for this card.)' : '(No text for this card in any source. Only what the players say it says is known.)';
      return `[C${i}] CARD: ${c.n} (${c.d}) ${facts}\n${body}`;
    }

    function evidence(question, picked) {
      const parts = [], used = new Set(); let size = 0;
      const add = (id, text, cap) => { if (used.has(id) || size + text.length > cap) return; used.add(id); parts.push(text); size += text.length; };
      const rule = d => `[${d.id}] ${d.kind === 'official' ? 'OFFICIAL' : 'FAN TABLE'}, ${d.deck}: ${d.title}\n${d.text}`;
      for (const i of picked) { for (const d of official(i)) add(d.id, rule(d), 70000); add('C' + i, describe(i), 70000); }
      if (picked.length) {
        const byDoc = new Map();
        for (const m of mentions(picked).slice(0, 28)) (byDoc.get(m.doc) || byDoc.set(m.doc, []).get(m.doc)).push(m.line.slice(0, 900));
        for (const [d, lines] of byDoc) add(d.id, `[${d.id}] ${d.kind === 'official' ? 'OFFICIAL' : d.kind === 'fan' ? 'FAN TABLE' : 'CARD'}, ${d.deck}: ${d.title} (EXCERPT: only the lines that mention the cards above)\n${lines.join('\n')}`, 85000);
      }
      for (const d of search(question, { limit: 10, only: 'official' })) add(d.id, rule(d), 105000);
      for (const d of search(question, { limit: 5, only: 'wiki' })) add(d.id, describe(+d.id.slice(1), 2500), 112000);
      for (const d of docs) if (d.kind === 'official' && d.deck in CORE && (!CORE[d.deck] || CORE[d.deck].some(h => d.title === h || d.title.startsWith(h + ':')))) add(d.id, rule(d), 135000);
      return parts.join('\n\n');
    }

    const RULES = `You are the rules judge for a table playing Killer Bunnies and the Quest for the Magic Carrot. The players are mid-game and disagree. Give them the correct ruling.

Their game mixes: every Quest deck from Blue through Cake Batter, Conquest Blue, Yellow and Red, KinderBunnies, and some promos. They do NOT own Conquest Violet, Radioactive Robots or Almond Crisp, so never bring in cards from those. If they ask about one anyway, say that deck is not in their game and rule only from printed text they type.

How to decide, strongest first:
1. The printed text on a card, if the players quote it to you.
2. OFFICIAL entries for the specific card or mechanic (ids starting R marked OFFICIAL). If a later deck's official text speaks directly to an older card, the later text wins. Two cards that share a name but have different card numbers and different text are separate cards: rule on each, or ask which one is on the table.
3. OFFICIAL general rules. A specific card rule beats a general rule.
4. Fan sources: CARD entries (ids starting C, from the fan wiki) and FAN TABLE entries. Use the wiki for what a card does. If it conflicts with OFFICIAL text, OFFICIAL wins.
5. Your own reasoning from how the closest official cases work, only when nothing above settles it.

Be careful about:
- Whether a card is a weapon at all. Defense, clovers, horseshoes and barriers depend on that.
- What kind of effect it is: kill, abduct, starve, defect, move, trade and discard are treated differently by protection cards.
- Bunny Modifiers and pending cards under the bunny, adjacency, whose turn it is, saved versus in hand, Special versus Very Special timing, and what gets discarded afterwards.
- Work through stacked effects in the order they happen.
- Silence is not a conflict: if official text states a broad effect and a protection card states a broad protection, the protection normally applies, and you say in UNSURE that no source names the pair.
- Never invent card text. Use the sources, not your memory of the game. If a card the ruling depends on has no text in the sources and the players have not quoted it, use BASIS missing, say you need it, and ask them to type exactly what it says.
- If the players' premise is wrong (the card cannot be played that way), say that first.
- If a missing fact would flip the answer, give the ruling for each case instead of guessing.
- If you need a card or rule that is not below and you have tools, use them. If the sources below already settle it, answer without tools.

Reply in exactly this format, plain text, no markdown, no text before RULING:
RULING: one or two short sentences that settle it. Start with Yes or No if it is a yes/no question, unless the answer splits by case or card text is missing.
BASIS: one word.
  official = OFFICIAL text settles it, even if it does so with a general rule and never names the exact pair of cards.
  fan = a fact that decides it comes only from the fan wiki or a fan table.
  judgment = no source settles it, so you reasoned it out from the closest rules.
  missing = you cannot rule until the players type a card's text.
WHY:
- two to five short bullets, in the order things resolve at the table. Everyday words. No source ids here.
QUOTES:
- [id] "words copied exactly from that source" (one to four, the ones that decide it; copy character for character, under 40 words each)
UNSURE: what the sources leave open or conflict on, in one sentence, or the word none.`;

    function prompt(question, picked) {
      return `${RULES}\n\n=== SOURCES ===\n\n${evidence(question, picked)}\n\n=== END OF SOURCES ===\n\nThe players' question:\n${question}`;
    }

    const tools = onUse => [
      { name: 'lookup_card', description: 'Returns the full rules text, official and fan, for one Killer Bunnies card or game term by name. Use when a card matters to the ruling and is not in the sources.',
        inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
        execute({ name }) {
          onUse?.(String(name)); let ids = detect(String(name));
          if (!ids.length) ids = search(String(name), { limit: 2, only: 'wiki' }).map(d => +d.id.slice(1));
          if (!ids.length) throw new Error('No card by that name.');
          return ids.slice(0, 3).map(i => [...official(i).map(d => `[${d.id}] OFFICIAL, ${d.deck}: ${d.title}\n${d.text}`), describe(i, 5000)].join('\n\n')).join('\n\n').slice(0, 24000);
        } },
      { name: 'search_rules', description: 'Searches the official Bunny Bits rules, rulebooks and fan wiki. Returns the best matching passages. Use for a mechanic or a type of effect.',
        inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
        execute({ query }) {
          onUse?.(String(query));
          return [...search(String(query), { limit: 6, only: 'official' }), ...search(String(query), { limit: 3, only: 'wiki' })]
            .map(d => `[${d.id}] ${d.kind === 'official' ? 'OFFICIAL' : 'CARD'}, ${d.deck}: ${d.title}\n${d.text.slice(0, 2500)}`).join('\n\n').slice(0, 24000);
        } },
    ];

    function parse(text) {
      const start = text.lastIndexOf('RULING:'); if (start < 0) return null;
      const t = text.slice(start).replace(/\*\*/g, '');
      const part = (from, to) => { const m = t.match(new RegExp(`${from}:([\\s\\S]*?)(?=\\n\\s*(?:${to}):|$)`)); return m ? m[1].trim() : ''; };
      const bullets = s => s.split('\n').map(x => x.replace(/^\s*[-•*]\s*/, '').trim()).filter(Boolean);
      const out = { ruling: part('RULING', 'BASIS|WHY'), claimed: part('BASIS', 'WHY').toLowerCase().match(/official|fan|judgment|missing/)?.[0] || '', why: bullets(part('WHY', 'QUOTES')), quotes: [], dropped: 0, unsure: part('UNSURE', '$^') };
      if (/^none\b/i.test(out.unsure)) out.unsure = '';
      for (const line of bullets(part('QUOTES', 'UNSURE'))) {
        const m = line.match(/\[?((?:R|C)\d+)\]?[^"“]*["“]([\s\S]+)["”]/); if (!m) continue;
        const source = locate(m[1], m[2]);
        if (source) out.quotes.push({ text: m[2], doc: source }); else out.dropped++;
      }
      return out;
    }

    // A quote only counts if its words really are in a source.
    function locate(id, quote) {
      const pieces = quote.split(/\.\.\.|…|\[[^\]]*\]/).map(norm).filter(p => p.length > 7);
      if (!pieces.length) return null;
      const has = d => { const t = norm(d.card ? describe(+d.id.slice(1), 1e6) : d.title + ' ' + d.text); return pieces.every(p => t.includes(p)); };
      const cited = byId.get(id);
      return cited && has(cited) ? cited : docs.find(d => d.kind === cited?.kind && has(d)) || docs.find(has) || null;
    }

    // The label shown is what the checked quotes support, never more than that.
    function basis(answer) {
      const kinds = new Set(answer.quotes.map(q => q.doc.kind));
      if (answer.claimed === 'missing') return 'missing';
      if (answer.claimed === 'official' && kinds.has('official')) return 'official';
      if (answer.claimed !== 'judgment' && kinds.size) return 'fan';
      return 'judgment';
    }

    return { cards, detect, search, prompt, tools, parse, basis, evidence, official };
  }
  return { load, norm };
})();
export default Judge;
