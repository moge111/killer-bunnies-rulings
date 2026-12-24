"""Downloads the rules sources into raw/. Safe to re-run; overwrites raw/."""
import concurrent.futures as cf, json, os, re, subprocess, time, urllib.parse, urllib.request

RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'raw')
OFFICIAL = 'https://killerbunnies.com'
WIKI = 'https://killerbunnies.fandom.com/api.php'
WANTED = r'bunny-bits|instructions|booster|starter|resources-|mixmaster|pink-circle|kinderbunnies|promo-cards'
KINDER_PDFS = {
    'kinder-1-rules': 'https://cdn.shopify.com/s/files/1/0845/0182/3800/files/KinderBunnies-1-Rules.pdf',
    'kinder-2-rules': 'https://cdn.shopify.com/s/files/1/0845/0182/3800/files/KinderBunnies-2-Rules.pdf',
}
FAN_TABLES = ('halo_holo_matrix',)
RENDER = ('Weapon Card', 'Terrible Misfortune Card', 'Very Terrible Misfortune Card', 'Rank Card', 'Mysterious Place Card',
          'Clover Card', 'Horseshoe Card', 'Zodiac Card', 'Safety Hazard Card', 'Bad News Card')

def get(url, tries=3):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 rules-reference/1.0'})
            return urllib.request.urlopen(req, timeout=60).read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 * (i + 1))

def api(**params):
    return json.loads(get(WIKI + '?' + urllib.parse.urlencode({**params, 'format': 'json', 'formatversion': '2'})))

def walk(**params):
    cont = {}
    while True:
        page = api(**{**params, **cont})
        yield page.get('query', {})
        if 'continue' not in page: return
        cont = page['continue']

def save(name, data):
    path = os.path.join(RAW, name); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(data if isinstance(data, bytes) else json.dumps(data, ensure_ascii=False).encode())

def official():
    index = get(OFFICIAL + '/sitemap.xml').decode()
    pages_map = next(u for u in re.findall(r'<loc>([^<]+)', index) if 'sitemap_pages' in u).replace('&amp;', '&')
    urls = [u for u in re.findall(r'<loc>([^<]+)', get(pages_map).decode()) if re.search(WANTED, u)]
    with cf.ThreadPoolExecutor(4) as pool:
        for url, body in zip(urls, pool.map(get, urls)): save('official/' + url.rsplit('/', 1)[1] + '.html', body)
    for name, url in KINDER_PDFS.items():
        save(f'pdf/{name}.pdf', get(url)); subprocess.run(['pdftotext', '-layout', f'{RAW}/pdf/{name}.pdf', f'{RAW}/pdf/{name}.txt'], check=True)
    return f'{len(urls)} official pages'

def fan_tables():
    for name in FAN_TABLES: save(f'fan/{name}.html', get(f'http://magiccarrot.com/games/{name}.html'))
    return f'{len(FAN_TABLES)} fan tables'

def wiki_pages():
    pages = {}
    for q in walk(action='query', generator='allpages', gaplimit='50', gapnamespace='0', gapfilterredir='nonredirects',
                  prop='revisions|categories', rvprop='content', rvslots='main', cllimit='500'):
        for p in q.get('pages', []):
            entry = pages.setdefault(p['title'], {'title': p['title'], 'cats': []})
            if p.get('revisions'): entry['text'] = p['revisions'][0]['slots']['main']['content']
            entry['cats'] += [c['title'][9:] for c in p.get('categories', [])]
    save('wiki/pages.json', list(pages.values()))
    todo = [p['title'] for p in pages.values() if re.search(r'\{\{(?:%s)' % '|'.join(RENDER), p['text'])]
    def render(title): return title, api(action='parse', page=title, prop='text')['parse']['text']
    with cf.ThreadPoolExecutor(6) as pool: save('wiki/rendered.json', dict(pool.map(render, todo)))
    return f'{len(pages)} wiki pages, {len(todo)} rendered'

def wiki_redirects():
    titles = {p['pageid']: p['title'] for q in walk(action='query', list='allpages', apfilterredir='redirects', aplimit='500') for p in q.get('allpages', [])}
    links = [(titles[r['fromid']], r['title']) for q in walk(action='query', list='allredirects', arlimit='500', arnamespace='0', arprop='ids|title')
             for r in q.get('allredirects', []) if r['fromid'] in titles]
    save('wiki/redirects.json', links)
    return f'{len(links)} nicknames'

if __name__ == '__main__':
    with cf.ThreadPoolExecutor(3) as pool:
        for job in [pool.submit(f) for f in (official, wiki_pages, wiki_redirects, fan_tables)]: print(job.result())
