"""Turns raw/ into data/cards.json and data/rules.json. Offline."""
import collections, glob, html, json, os, re

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
RAW, DATA = os.path.join(ROOT, 'raw'), os.path.join(ROOT, 'data')
PROMO_SERIES = r'\b(?:Pi|Omega|Psi|Nu|Theta|Phi|Sigma)\b'
NOT_OWNED = {'conquest-violet', 'radioactive-robots', 'almond-crisp'}
DECKS = {  # page slug: (deck label, game)
    'blue': ('Quest Blue/Yellow', 'Quest'), 'red': ('Quest Red', 'Quest'), 'violet': ('Quest Violet', 'Quest'),
    'orange': ('Quest Orange', 'Quest'), 'green': ('Quest Green', 'Quest'), 'twilight-white': ('Quest Twilight White', 'Quest'),
    'stainless-steel': ('Quest Stainless Steel', 'Quest'), 'perfectly-pink': ('Quest Perfectly Pink', 'Quest'),
    'wacky-khaki': ('Quest Wacky Khaki', 'Quest'), 'ominous-onyx': ('Quest Ominous Onyx', 'Quest'),
    'chocolate': ('Quest Chocolate', 'Quest'), 'fantastic': ('Quest Fantastic', 'Quest'),
    'caramel-swirl': ('Quest Caramel Swirl', 'Quest'), 'creature-feature': ('Quest Creature Feature', 'Quest'),
    'pumpkin-spice': ('Quest Pumpkin Spice', 'Quest'), 'la-di-da-london': ('Quest La-Di-Da London', 'Quest'),
    'cake-batter': ('Quest Cake Batter', 'Quest'), 'conquest-blue': ('Conquest Blue/Yellow', 'Conquest'),
    'conquest-red': ('Conquest Red', 'Conquest'), 'conquest-violet': ('Conquest Violet', 'Conquest'),
    'radioactive-robots': ('Quest Radioactive Robots', 'Quest'), 'almond-crisp': ('Quest Almond Crisp', 'Quest'),
}
LISTS = {'blue': 'blue-starter-deck', 'conquest-blue': 'conquest-blue-starter-deck',
         'radioactive-robots': 'radioactive-robots-booster-deck', 'almond-crisp': 'almond-crisp-booster-deck'}
JUNK = re.compile(r'^(Killer Bunnies.*|Kinder ?[Bb]unnies.*|Future Polls|Jeffrey Neil.*|Creative Team.*|The Journey.*|The Ultimate.*|List of Weapons|Meta|Flavor Cards|Bunny Bits|Sigma Booster.*|Pi Booster.*|Special Features|Bunny Bytes.*|Alien Ship|Spectral.*|Daystrom.*|Radiation Marker|Bounce .*|Oxygen|Cosmic Cash.*)$')
OTHER_GAMES = re.compile(r'Deep Blue|Laser Red|Solar Yellow|LITE|Jupiter|Odyssey|Heroes')
WIKI_URL = 'https://killerbunnies.fandom.com/wiki/'
OFFICIAL_URL = 'https://killerbunnies.com/pages/'

def tidy(t):
    t = html.unescape(t).replace('\u200b', '').replace('\xa0', ' ')
    t = re.sub(r'[ \t]+', ' ', t)
    return re.sub(r'\n\s*\n+', '\n\n', re.sub(r' *\n *', '\n', t)).strip()

def page_text(slug):
    t = open(f'{RAW}/official/{slug}.html', encoding='utf8').read()
    m = re.search(r'<main.*?</main>', t, re.S); t = m.group(0) if m else t
    t = re.sub(r'<(script|style|noscript|svg).*?</\1>', '', t, flags=re.S)
    t = re.sub(r'\s*\n\s*', ' ', t)
    t = re.sub(r'<h([1-6])[^>]*>', lambda m: '\n\n' + '#' * int(m[1]) + ' ', t)
    t = re.sub(r'<li[^>]*>', '\n- ', t)
    t = re.sub(r'<(br|/p|/div|/tr|/h\d|/li|/ul|/ol)[^>]*>', '\n', t)
    return re.sub(r'- *\n+ *(?=\S)', '- ', tidy(re.sub(r'<[^>]+>', '', t)))

def is_heading(line):
    bare = re.sub(r'\([^)]*\)', '', line).strip()
    if line.startswith('- ') or len(line) > 110: return False
    return bool(re.match(r'(\d{2,4}[a-z]?(?:-\d+)?:\s*)+\S', line)) or (len(re.findall('[A-Z]', bare)) >= 3 and not re.search(r'[a-z]', bare))

def sections(slug, deck):
    text = re.split(r'\n#+ *\n+(?=.*\n*#* ?ADD THIS|[^#]*#+ MISSING A FUTURE)|\n#+ MISSING A FUTURE CARD', page_text(slug))[0]
    out, part, head, body = [], '', '', []
    def flush():
        b = '\n'.join(body).strip()
        title = head
        if re.match(r'RULE #\d', head): title, _, b = head + ': ' + b.partition('\n')[0], '', b.partition('\n')[2]
        b = b.split('\n- ## AM I MISSING')[0].split('## AM I MISSING')[0].strip()
        if len(b) > 40 and head != 'RESOURCES' and not b.startswith('Download →'):
            out.append({'d': deck, 'h': title or part or 'Overview', 'x': b, 'u': OFFICIAL_URL + slug})
    for line in text.split('\n'):
        line = line.strip()
        hashes = re.match(r'(#+) *(.*)', line)
        if hashes:
            flush(); body = []; title = hashes[2].strip()
            if len(hashes[1]) <= 2: part, head = title, ''
            else: head = title
        elif line and is_heading(line): flush(); body = []; head = line
        elif line: body.append(line)
    flush()
    return out

def wiki_params(t):
    t = re.sub(r'\{\{([A-Z][a-z]+(?:_[A-Za-z0-9/]+)+)', lambda m: '{{' + m[1].replace('_', ' '), t)
    m = re.search(r'\{\{(?!Card Image)([A-Z][A-Za-z ]*Card[A-Za-z ]*?|Weapon Card 50/50)\s*\|', t)
    if not m: return '', {}, t
    depth, j = 0, m.start()
    while j < len(t):
        if t[j:j+2] in ('{{', '}}'):
            depth += 1 if t[j] == '{' else -1; j += 2
            if depth == 0: break
        else: j += 1
    block = t[m.start()+2:j-2]; pr = {}
    for x in re.split(r'\n\s*\|', block)[1:] if '\n' in block else re.split(r'\|', block)[1:]:
        if '=' in x: k, v = x.split('=', 1); pr[k.strip().lower()] = v.strip()
    return m[1].strip(), pr, t[:m.start()] + t[j:]

def strip_templates(t):
    t = re.sub(r'\{\{[Dd](?:ice|ie)\|([^{}]*)\}\}', lambda m: ', '.join(m[1].split('|')) + ' dice', t)
    t = re.sub(r'\{\{[Kk][Dd]\|?([^{}|]*)\}\}', r'\1 Kaballa Dolla', t)
    while True:
        n = re.sub(r'\{\{[^{}]*\}\}', '', t)
        if n == t: return t
        t = n

def wiki_plain(t):
    t = re.sub(r'<!--.*?-->|<ref[^>/]*/>|<ref.*?</ref>|<gallery.*?</gallery>|<references ?/>', '', t, flags=re.S)
    t = strip_templates(t)
    t = re.sub(r'\[\[(?:File|Image):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]|\[\[Category:[^\]]*\]\]', '', t)
    t = re.sub(r'\[\[:?(?:[^\]|]*\|)?([^\]]*)\]\]', r'\1', t)
    t = re.sub(r'\[https?://\S+ ([^\]]*)\]', r'\1', t)
    t = re.sub(r"'''?|</?[a-zA-Z][^>]*>|__\w+__", '', t)
    t = re.sub(r'\{\|.*?\n|\|\}|^\|-.*$', '\n', t, flags=re.M); t = re.sub(r'^[|!] ?', '', t, flags=re.M)
    t = tidy(t)
    t = re.sub(r'(?ms)^(=+) *(Trivia|References|Gallery|Mathcraft|Card Image Variations|Images|External Links|Printing[^=]*) *\1\s*?$.*?(?=^=[^=]|^==[^=]|\Z)', '', t)
    t = re.sub(r'(?m)^=+ *(.*?) *=+$\n*(?=^=|\Z)', '', t)
    return tidy(re.sub(r'(?m)^=+ *(.*?) *=+$', r'\1:', t))

def rendered_plain(h):
    h = re.sub(r'<div id="toc".*?</ul>\s*</div>', '', h, flags=re.S)
    h = re.sub(r'<(aside|table|style|script|figure).*?</\1>|<div class="(?:toc|quote|infobox).*?</div>|<span class="mw-editsection.*?</span></span>|<sup.*?</sup>', '', h, flags=re.S)
    h = re.sub(r'<h([1-6])[^>]*>(.*?)</h\1>', lambda m: '\n==' + re.sub('<[^>]+>', '', m[2]) + '==\n', h, flags=re.S)
    h = re.sub(r'<li[^>]*>', '\n* ', h); h = re.sub(r'</(p|li|ul|div)>|<br[^>]*>', '\n', h)
    return wiki_plain(html.unescape(re.sub(r'<[^>]+>', '', h)))

def norm(s): return re.sub(r'[^a-z0-9]+', ' ', html.unescape(s).lower().replace('’', '').replace("'", '')).strip()

def main():
    owned, unowned, listed = {}, set(), []
    for slug, (label, game) in DECKS.items():
        text = page_text(LISTS.get(slug, slug + '-booster'))
        for cin, name in re.findall(r'^- ?(\d{4})\s*[–-]\s*(.+)$', text, re.M):
            if slug in NOT_OWNED: unowned.add(cin); continue
            deck = label
            if '/' in label:
                deck = game + (' Blue' if int(cin) <= {'Quest': 110, 'Conquest': 880}[game] else ' Yellow')
            owned[cin] = {'n': name.strip(), 'd': deck, 'g': game}; listed.append(cin)
    kinder = {}
    for slug, deck in (('kinderbunnies-their-first-adventure', 'Kinder First Adventure'), ('kinderbunnies-their-second-adventure', 'Kinder Second Adventure')):
        for cin, name in re.findall(r'^- ?(\d{3})\s*[–-]\s*(.+)$', page_text(slug), re.M): kinder[cin] = {'n': name.strip(), 'd': deck, 'g': 'Kinder'}

    rules = []
    for slug, (label, game) in DECKS.items():
        if slug in NOT_OWNED: continue
        page = {'conquest-blue': 'conquest-blue-starter-bunny-bits'}.get(slug, slug + '-bunny-bits')
        rules += sections(page, label)
    for slug, label in (('blue-starter-instructions', 'Quest rulebook'), ('conquest-blue-starter-instructions', 'Conquest rulebook'),
                        ('mixmaster-conquest', 'Mixing Quest and Conquest'), ('resources-mixmaster-kinder', 'Mixing in KinderBunnies'),
                        ('pink-circle', 'Pink Circle clarification'), ('promo-cards', 'Promo cards')):
        rules += sections(slug, label)
    for i, r in enumerate(rules): r['id'] = i

    pages = json.load(open(f'{RAW}/wiki/pages.json')); rendered = json.load(open(f'{RAW}/wiki/rendered.json'))
    aliases = collections.defaultdict(list)
    for a, b in json.load(open(f'{RAW}/wiki/redirects.json')): aliases[b].append(a)
    cards, covered = [], set()
    for p in pages:
        kind, pr, rest = wiki_params(p['text']); cats = ' | '.join(p['cats'])
        if OTHER_GAMES.search(pr.get('deck') or cats) and not re.search(r'\(Quest\)|\(Conquest\)', cats): continue
        ids = re.findall(r'\d{3,4}', re.sub(PROMO_SERIES + r'\s*\d+', '', pr.get('cardid', ''))); is_kinder = 'inder' in cats + pr.get('game', '') + kind + pr.get('deck', '') or pr.get('deck') in ('Sky Blue', 'Sunshine Yellow')
        src = kinder if is_kinder else owned
        ids = [i if is_kinder else i.zfill(4) for i in ids]
        have = [i for i in ids if i in src]
        promo = re.search(PROMO_SERIES + '|Promo', ' | '.join((pr.get('deck', ''), pr.get('cardid', ''), cats)))
        if ids and not have and not promo: continue
        text = rendered_plain(rendered[p['title']]) if p['title'] in rendered else wiki_plain(rest)
        concept = not kind
        if concept and (len(text) < 60 or re.search(r'Booster Deck\b|Starter Deck|Blog|Community|template', p['title'] + cats, re.I) and 'Concept' not in cats): 
            if not have: continue
        if concept and not have and JUNK.match(p['title']): continue
        name = re.sub(r"'''?|\[\[|\]\]|<[^>]+>", '', pr.get('name', '')) or p['title']
        if kind in ('Clover Card', 'Horseshoe Card'): name = p['title']
        card = {'n': name if '{' not in name else p['title'], 'w': WIKI_URL + p['title'].replace(' ', '_'), 'x': text}
        if have:
            covered |= {('K' if is_kinder else '') + i for i in have}
            card['c'] = have; card['d'] = src[have[0]]['d']; card['g'] = src[have[0]]['g']; card['o_names'] = sorted({src[i]['n'] for i in have})
        elif promo and not concept: card['d'] = 'Promo'
        else: card['d'] = 'Concept'
        for key, field in (('type', 't'), ('kind', 'k'), ('level', 'l')):
            if pr.get(key): card[field] = wiki_plain(pr[key])
        if not card.get('t') and kind in ('Weapon Card', 'Clover Card', 'Horseshoe Card', 'Rank Card', 'Weapon Card Dated', 'Weapon Card Gender'): card['t'] = 'Run'
        if not card.get('k') and kind and kind != 'Quest Card': card['k'] = kind.replace(' Card', '')
        ag = pr.get('aggressive', ''); 
        if ag: card['a'] = ag.lower().startswith('y')
        elif 'Aggressive' in p['cats'] or 'Weapon' in kind: card['a'] = True
        elif 'Non-Aggressive' in p['cats']: card['a'] = False
        names = {p['title'], *aliases.get(p['title'], []), *card.pop('o_names', [])}
        card['s'] = sorted({x for x in map(norm, names) if x and x != norm(card['n'])})
        cards.append(card)
    base = lambda n: re.sub(r'^the ', '', norm(re.split(r' [–-] |\(', n)[0]))
    known = collections.defaultdict(list)
    for c in cards:
        if c['d'] != 'Concept': known[base(c['n'])].append(c)
    for i in listed:
        if i in covered or re.search('Dolla|Carrot #', owned[i]['n']): continue
        twins = known.get(base(owned[i]['n']), [])
        same = [c for c in twins if set(norm(owned[i]['n']).split()) <= set(norm(c['n'] + ' ' + ' '.join(c['s']) + ' bunny modifier').split())] or twins
        if len(same) >= 1 and owned[i]['n'].split(' –')[0] not in ('Lucky Horseshoe', 'Lucky Clover', 'Feed The Bunny', 'Celebrity Bunny'):
            same[0].setdefault('c', []).append(i); covered.add(i)
    missing = [(i, owned[i]) for i in listed if i not in covered] + [('K' + i, kinder[i]) for i in kinder if 'K' + i not in covered]
    groups = collections.OrderedDict()
    for i, c in missing: groups.setdefault((c['n'], c['d']), {'n': c['n'], 'c': [], 'd': c['d'], 'g': c['g'], 'x': '', 's': []})['c'].append(i.lstrip('K'))
    cards += groups.values()

    by_cin = collections.defaultdict(list); by_name = collections.defaultdict(list)
    for r in rules:
        for cin in re.findall(r'\b(\d{4})(?=[a-z]?:|-)', r['h']): by_cin[cin].append(r['id'])
        by_name[norm(re.sub(r'\d{2,4}[a-z]?(?:-\d+)?:|\(.*?\)', '', r['h']))].append(r['id'])
    for c in cards:
        ids = {i for cin in c.get('c', []) if c.get('g') != 'Kinder' for i in by_cin[cin]}
        for nm in {norm(c['n']), re.sub(r'^the ', '', norm(c['n'])), 'the ' + norm(c['n']), *c['s']}: ids |= set(by_name.get(nm, []))
        if ids: c['o'] = sorted(ids)
    t = open(f'{RAW}/fan/halo_holo_matrix.html', encoding='utf8', errors='replace').read()
    rows = [[tidy(re.sub(r'<[^>]+>', '', td)) for td in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S)] for tr in re.findall(r'<tr.*?</tr>', t, re.S)]
    lines = [re.sub(r'\s+', ' ', f"{r[0]}: affects a Halo'd bunny? {r[1]}. Affects the Holographic Bunny? {r[2]}.") for r in rows if len(r) == 3 and r[1][:2] in ('No', 'Ye')]
    rules.append({'id': len(rules), 'd': 'MagicCarrot.com', 'h': 'Cards that affect a bunny with The Heavenly Halo, or the Holographic Bunny', 'x': '\n'.join(lines), 'u': 'http://magiccarrot.com/games/halo_holo_matrix.html', 'f': 1})
    os.makedirs(DATA, exist_ok=True)
    dump = lambda name, rows: open(f'{DATA}/{name}', 'w').write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
    dump('cards.json', cards); dump('rules.json', rules)

    print(len(owned) + len(kinder), 'owned card numbers;', len(cards), 'entries;', len(rules), 'rule sections;', sum(len(r['x']) for r in rules), 'rule chars;', sum(len(c['x']) for c in cards), 'wiki chars')
    print('no wiki page:', len(missing), [f"{i} {c['n']}" for i, c in missing if not re.search('Dolla|Bunny Buck|Carrot', c['n'])][:90])
    bare = [c for c in cards if len(c['x']) < 40 and not c.get('o') and c['d'] != 'Concept' and not re.search('Dolla|Buck|Carrot|Bunny Normal|Half Color|^Kinderbunny$|Celebrity|Specialty', c.get('k', '') + c['n'])]
    print('no text at all:', len(bare), [(c.get('c', ['?'])[0], c['n'], c.get('k')) for c in bare][:150])

if __name__ == '__main__': main()
