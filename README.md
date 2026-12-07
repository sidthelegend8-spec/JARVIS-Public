# JARVIS-Public

A voice assistant for Windows, powered by Google's Gemini Live. Talk to J.A.R.V.I.S. (or F.R.I.D.A.Y., if
you prefer a female voice) and it answers out loud, looks at your screen, researches the web, remembers things about you, opens apps and websites, and
connects to MCP servers and web APIs.

**Step-by-step install guide with screenshots: [jarvis-t1.vercel.app](https://jarvis-t1.vercel.app)**

All you need is a Windows PC or a Mac, a microphone, and a free Gemini key from Google.

---

## 1. Download and install (no coding needed)

1. Open the **[Releases page](https://github.com/sidthelegend8-spec/JARVIS-Public/releases/latest)**.
2. Under **Assets**, click **`JARVIS-Public-Setup-1.1.1.exe`** to download it (about 120 MB).
   On a Mac, see [On a Mac](#on-a-mac) below.
3. Double-click the downloaded file.
4. Windows may show a blue box saying **"Windows protected your PC"**. This appears for apps that are not
   code-signed (signing certificates cost money; the code is all here to read). Click **More info**, then
   **Run anyway**.
5. Pick where to install it, click **Install**, then **Finish**. JARVIS opens, and a **JARVIS** shortcut is
   added to your desktop and Start menu.
6. The first time it opens, it asks **who should answer**: **J.A.R.V.I.S.** (male voice, British) or
   **F.R.I.D.A.Y.** (female voice, soft Irish accent). See [JARVIS or FRIDAY](#jarvis-or-friday).

### On a Mac

1. On the Releases page, download **`JARVIS-Public-1.1.1-arm64.dmg`** for Apple silicon (M1 or newer, or the A18 Pro in
   the MacBook Neo; Apple menu > About This Mac says "Chip: Apple ...") or **`JARVIS-Public-1.1.1-x64.dmg`** for an Intel Mac.
2. Open the `.dmg` and drag **JARVIS-Public** into **Applications**.
3. Open it from Applications. The app is not notarized by Apple (that needs a paid developer account), so
   macOS says it could not verify it. Click **Done**, open **System Settings > Privacy & Security**, scroll
   down and click **Open Anyway** next to JARVIS-Public, then **Open Anyway** again.
4. Allow the microphone when asked. For "What's on my screen?", also allow **Screen Recording** in
   **Privacy & Security** when asked.

On a Mac, everything works except opening desktop apps by name, which is Windows only for now.

## 2. Get your free Gemini key (about 2 minutes)

1. Go to **[aistudio.google.com/apikey](https://aistudio.google.com/apikey)** and sign in with a Google account.
2. Click **Create API key**, then copy the key.
3. In JARVIS, open the **KEYS** tab, paste the key into **Gemini API Key**, click **Test**, then **Save**.

Your key stays on your PC. JARVIS has no keys built in: everyone uses their own.

## 3. Talk to him

1. Go back to the **HUD** tab and click the round microphone button. Allow the microphone if Windows asks.
2. Speak normally. Things to try:
   - "What's on my screen?" (he takes a look and tells you)
   - "Research electric cars" (a board of sources and a summary appear in the **RESEARCH** tab)
   - "Open YouTube and search for lo-fi music"
   - "What's in my downloads folder?"
   - "Remember that my favourite colour is blue"
   - "Open Spotify"
   - "Standby" (he goes quiet until you say "Hey Jarvis")
3. Click the microphone again to mute him.

## The tabs

| Tab | What it does |
|---|---|
| **HUD** | The main screen: talk to JARVIS, see what he is doing, your local time (and weather once you set a city in Settings) |
| **CHAT** | Every conversation, written out |
| **MCP** | Connect MCP servers to give him new tools |
| **API** | Connect web services (weather, web search and others) with their keys |
| **MEMORY** | What he remembers about you; edit, star or delete anything |
| **BROWSER** | Saved links you can open by name ("open my bank") |
| **SKILLS** | Your own commands: a trigger phrase and the steps it stands for |
| **RESEARCH** | Research boards: the sources pinned together with red string, and a written summary. Ask by voice or type a topic |
| **KEYS** | All your API keys in one place: Gemini (required), up to 10 backup Gemini keys, Canvas (read only), mem0 (optional) and any API-tab services |

The gear icon (top right) opens **Settings**: assistant (JARVIS or FRIDAY), voice engine, voice, home city, and a test that checks he can
see your screen.

## JARVIS or FRIDAY

| | J.A.R.V.I.S. | F.R.I.D.A.Y. |
|---|---|---|
| Voice | Male (Charon), British | Female (Kore), soft Irish accent |
| Calls you | sir | boss |
| Wake word in standby | "Hey Jarvis" | "Hey Friday" |

You choose on first launch. To switch later, click the name at the top left (**SYS.ON // ...**) or pick
**Assistant** in Settings. A conversation in progress ends, and the next press of the mic uses the new voice.

## Backup keys

A free Gemini key has a daily limit. In the **KEYS** tab, under **Backup Gemini keys**, you can add up to 10
more. When a key runs out of quota (or Google refuses it), the next one takes over by itself: the main key
first, then the backups in order. A key that ran out rests for 15 minutes; a refused key rests for a day.
Keys made in **different Google Cloud projects** each have their own limit; keys in the same project share one.

## Canvas (read only)

The assistant can read your school's Canvas: your courses and current grades, what is due in the next two
weeks, missing work, and announcements. Ask things like "What's due this week?" or "Do I have missing work?"

1. In Canvas, open **Account**, then **Settings**, then **+ New access token**. Copy the token.
2. In the **KEYS** tab, under **Canvas**, paste your school's Canvas address (any Canvas page from your browser
   works) and **Save**. Paste the token, click **Test**, then **Save**.

**It can only read. Nothing is ever submitted, posted or changed.** This is enforced in three places, each
covered by `npm run test:canvas`:

- **One door to Canvas.** Every request the app makes to Canvas goes through `server/canvas.ts`, which only
  sends `GET` requests, with no body, to a fixed list of read addresses (profile, courses, planner, missing
  submissions, announcements). Redirects are refused, so the token never follows one anywhere else. The file
  does not contain the words for any other kind of request; the test checks that.
- **Read tools only.** The assistant gets four Canvas tools (courses, due, missing, announcements). None of
  them takes an address or any text to send.
- **The browser cannot open Canvas.** The browser the assistant drives cannot even look up a Canvas address
  (`instructure.com`, `canvaslms.com`, or your school's own Canvas address), and every request to one is
  blocked, so it cannot click "Submit" on a Canvas page.

Canvas tokens themselves cannot be limited to reading, so keep yours private like a password. If you connect
your own MCP servers or API tools, those are yours to vet: this guarantee covers the app's own code.

## Voice engines

JARVIS starts on **Gemini 3.8 Live**. If your key or Google will not start it, he switches by himself to
**Gemini 3.1 Flash Live**, and then to **Gemini 2.5**. You can pick a starting engine in Settings.

## Research

Say "Research ..." or type a topic in the RESEARCH tab. In 20 to 40 seconds you get up to 12 sources and a
three-paragraph summary with numbered links to each source. It uses Gemini with Google Search when your key
allows it; some free keys do not, and then it reads Google News and Wikipedia instead. No extra key needed.

## Privacy

- Your keys, chats, memories and research are saved only on your PC, in `%APPDATA%\JARVIS-Public`.
- What you say, and screenshots when you ask him to look at your screen, go to Google's Gemini service using
  your own key. Nothing goes anywhere else.
- Screenshots are never saved to disk.
- If you add Canvas, your token is sent only to your school's Canvas address, and only to read.

## Troubleshooting

- **He does not answer**: open the KEYS tab and click **Test** next to your Gemini key. Check the microphone is
  allowed (Windows Settings > Privacy & security > Microphone).
- **"Gemini 3.8 Live would not start"** in the activity log: normal on some keys; he moves to 3.1 or 2.5 on his own.
- **"Could not reach Canvas at that address"**: check the address in the KEYS tab starts with `https://` and
  is the one you use to log in to Canvas.
- **Research says Google Search is not available**: he falls back to news and Wikipedia automatically.
- **Windows SmartScreen warning**: see step 4 of the install.

## For developers: build from source

Requires Node.js 20 or newer.

```bash
npm ci
npm run dev        # run in the browser at http://localhost:3000
npm run electron   # build and run as the desktop app
npm test           # type check and the test scripts
npm run dist       # build the Windows installer into release/
```

## Credits and license

A fan-made assistant inspired by the AI in the Iron Man films. Not affiliated with Marvel or Disney.

MIT License: see [LICENSE](LICENSE).
