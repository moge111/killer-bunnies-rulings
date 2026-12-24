# Bunny judge

Ask any Killer Bunnies card scenario and get a ruling, with the rule behind it. Unofficial fan project.

## How it works

- `docs/index.html` is the public page, served by GitHub Pages. It holds no key and no rules text.
- `relay/server.mjs` runs on a computer at home. It finds the cards and rules a question is about, asks Claude (`claude-opus-5-6`) and sends back the ruling with short quotes and links. Every quote is checked against the source before it is shown.
- `relay/engine.js` does the card matching, the prompt and the quote check.
- `data/` and `raw/` are built locally and never committed: the rules text belongs to its publishers.

Each ruling is labelled: official rules, fan wiki, judgment call, or missing card text.

## Set up

```
npm install
python3 tools/fetch.py     # downloads the official rules pages and the fan wiki into raw/ (needs pdftotext)
python3 tools/build.py     # turns raw/ into data/
cp relay/config.example.json relay/config.json    # then set the group code and your GitHub Pages address
./setup.sh                 # asks for the Claude key, signs in to GitHub
npm start
```

The relay listens on localhost only. Put an HTTPS address in front of it and set that address as `RELAY` in `docs/index.html`.

The relay also serves the page itself at its own address. Use that link on devices in the same Tailscale network, where Chrome blocks the GitHub page from reaching the relay.

Friends open the page with the group code after a `#`: `https://YOUR-GITHUB-NAME.github.io/killer-bunnies-rulings/#CODE`. To lock everyone out, change `code` in `relay/config.json` and restart the relay. `questionsPerDay` caps the cost. `relay/usage.json` shows today's questions and an estimate of the dollars spent.

Claude Opus 5.6 needs 30-day data retention, so Anthropic keeps questions for that long.

## After a new deck

Edit `DECKS` and `NOT_OWNED` in `tools/build.py` and the deck list in the prompt in `relay/engine.js`, then run `fetch.py` and `build.py` and restart the relay.

## Check accuracy

`node tools/test.mjs write <dir>` writes 28 prompts: 16 with a known answer (which cards affect a Halo or the Holographic Bunny, with that table withheld) and 12 hard scenarios to read by eye. Save each reply as `<dir>/N.answer.txt`, then run `node tools/test.mjs score <dir>`.

## Known gaps

About 25 KinderBunnies Second Adventure cards (Madame Cure, Veggie Pirate, Save Me and others) have no published text. The judge asks players to type what the card says.

## Sources

[killerbunnies.com](https://killerbunnies.com/pages/resources) (official), [Killer Bunnies Wiki](https://killerbunnies.fandom.com) (CC BY-SA), [MagicCarrot.com](http://magiccarrot.com/games/halo_holo_matrix.html).
