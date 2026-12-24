#!/bin/zsh
# Saves the Claude key for the relay, then signs in to GitHub. Run it yourself: ./setup.sh
cd "${0:A:h}" || exit 1

echo "Step 1 of 2: Claude key"
echo "Paste the key, then press Return. It stays hidden."
read -s "key?Key: "; echo
if [[ -z "$key" ]]; then echo "Nothing was pasted. Run ./setup.sh again."; exit 1; fi
(umask 077; print -r -- "$key" > relay/anthropic.key)
unset key
if node --input-type=module -e '
import fs from "fs"; import Anthropic from "@anthropic-ai/sdk";
await new Anthropic({ apiKey: fs.readFileSync("relay/anthropic.key", "utf8").trim(), baseURL: "https://api.anthropic.com" }).models.list({ limit: 1 });
' 2>/dev/null; then echo "The key works and is saved on the mini."
else rm relay/anthropic.key; echo "Claude did not accept that key, so it was not kept. Run ./setup.sh again."; exit 1; fi

echo; echo "Step 2 of 2: GitHub"
if gh auth status >/dev/null 2>&1; then echo "Already signed in."; else gh auth login -h github.com -p https -w || exit 1; fi
echo; echo "All set."
