# Wearabouts

**Tell it where you are going. See what to wear.**

Wearabouts is a free web app that dresses a 3D figure in the clothes you own. It reads the real forecast, picks an outfit from your closet, and shows it on a figure with your measurements, your skin colour and, if you like, your face. It installs like an app, works offline, and needs no account.

**Open it: https://vskrch.github.io/wearabouts/** (Chrome recommended)

![The closet screen with an outfit on the 3D figure](../../assets/projects/wearabouts/cover.webp)

| | |
| --- | --- |
| Cost | Free. An AI is optional, and you connect your own |
| Account | None |
| Your data | In your browser, unless you turn on sync or ask an AI. [Privacy](privacy.html) |
| Works without AI | Yes: outfits, forecast, closet, colour and fit advice |
| Licence | MIT for everything added here. The original work belongs to its author. [Credits](NOTICE.txt) |

## Contents

[Features](#features) · [Connect an AI](#connect-an-ai) · [Use your closet in Muse, ChatGPT or another AI chat](#use-your-closet-in-an-ai-chat-mcp-connector) · [Privacy](#privacy-and-safety) · [How it is built](#how-it-is-built) · [Run and test it](#run-and-test-it) · [Limits](#known-limits) · [Licence and credits](#licence-and-credits)

## Features

### Closet: what do I wear?

- Type a place or an event ("dinner in Lisbon in May", "work tomorrow in Ottawa"), or press Work, Dinner, A weekend walk or A wedding.
- For the next 16 days it uses the live forecast of Open-Meteo: temperature, how it feels, rain, snow and wind. For later dates it uses the usual weather of that month.
- Each outfit says why each piece is there, how much of it you own, and who chose it: the app's own rules, or the AI that you connected.
- Change it: **Another outfit**, **Warmer** or **Cooler**, the next choice for a single piece, or words such as "different shoes".
- 12 styles, from Classic to Street and Evening. Keep up to 24 outfits, or keep one for today or a later day.

### Your clothes

- **Add up to 60 photos at once.** The app cuts each garment out of its photo on your device, reads its colours and guesses its type. You check one list, fix what is wrong and add everything with one press. Photos that look the same are marked.
- On 370 real test photos, 89 % were cut out cleanly, and the type was right for about 8 in 10. When the app is not sure, it says so. A connected AI can name the items for you.
- Or describe a piece in words. A closet holds up to 400 items.

- **Find things:** search by name, colour, cloth or kind, and filter by type, in the wash, stored, or not worn for 60 days.
- **In the wash:** outfits leave the item out until you press **All clean**.

### Trips and weeks

- Type a city, the first day and up to 14 days. You get **one outfit for each day from the clothes you own**, for the real forecast there, and it says what your closet lacks ("No raincoat: take an umbrella").
- Choose what each day is for: everyday, work, dinner out, outdoors or a formal event. **Another** changes one day and leaves the others.
- A trip packs few shoes and coats and repeats trousers before tops. A week at home varies more and leaves out what you wore in the last four days.
- **Packing list** with ticks, basics for the number of days and the weather, and your own lines. Copy it as text.
- On the day itself, **Style me** shows what you planned.

### Diary

- Press **I wore this** under an outfit, or add it for an earlier day.
- See how many of your clothes you wear, what you wear most, what you have not worn for 60 days, and, with a price, **what each item costs for each wear**.

### The figure

- A 3D figure of a woman or a man, drawn in the browser with WebGL 2, that you can drag, turn to front, side and back, or spin by 360°.
- 136 garment shapes with cloth, folds and light. 69 of them fit the man's figure.
- Five measurements shape it: height, shoulders, chest, waist and hips.
- **Like me:** put your own face on the figure, with your skin and hair colour, and let the app work out your measurements from one full-body photo and your height. All of it happens on your device.
- **On me:** see the outfit on your own photo. An image AI (OpenAI or Google) makes the picture. For adults only.
- A device without WebGL 2 shows a flat drawing instead.

### Fit and Colour

- Fit advice from your five measurements. It describes clothes and never judges a body.
- Which colours look good near your face, from your skin, hair, eye and lip colour. It uses the 159 colours of Sanzo Wada's *A Dictionary of Colour Combinations* (1933).
- A skin colour diary, to compare readings over time.

### Shop for me

- Name something you want to buy. The app shows kinds of it on your figure, you say Yes or No, and it writes a message that an AI chat can use to search real shops.

### Share

- **Share** makes a picture of the figure with the names of the clothes, to send or save. It is made on your device.

### Backup, sync and offline

- Save everything to one file and restore it, or add only its clothes. Your AI key and your face are never in it.
- Optional sync between devices, with a small [server](../../server/) that you or a friend runs. Changes from two devices are joined, not overwritten.
- After the first visit it opens without a connection. A new version is installed whole or not at all.
- **Delete everything** removes it all, on the server too.

## Connect an AI

Nothing in the app is a stored or pretended AI answer. Without an AI, the app chooses by its own rules and says so. To connect one, press **AI** at the top right.

| AI | How | Who pays |
| --- | --- | --- |
| **ChatGPT plan** (Plus or Pro) | **Continue with ChatGPT**, in the [version on your own computer](../../local/) | Your ChatGPT plan |
| **OpenRouter** | **Continue with OpenRouter**, one sign-in for GPT, Gemini, Claude and many others | Your OpenRouter credit |
| **OpenAI** | API key | Your OpenAI account |
| **Google Gemini** | API key | Your Google account |
| **Meta Muse** | API key from [dev.meta.ai](https://dev.meta.ai) | Your Meta account |
| **Claude** | API key | Your Anthropic account |
| **Shared AI** | Access code of a Wearabouts [server](../../server/) | The person who runs the server, with limits |
| **Any other AI** | Any OpenAI-compatible address, also a local model such as Ollama | Depends on it |

Adding another service takes one line in the list `P` at the top of [`js/ai.js`](js/ai.js), if it is OpenAI-compatible and allows calls from a browser.

"On me" needs OpenAI or Gemini, because it makes pictures.

## Use your closet in an AI chat (MCP connector)

The other direction: an AI chat works with your Wearabouts closet. The repo has a connector for the [Model Context Protocol](https://modelcontextprotocol.io), so it works with **Meta Muse** (as a custom connector), **ChatGPT**, and other apps that can use an MCP server.

You can then ask, for example: *"Look at my Wearabouts closet and the weather in Ottawa on Friday. What should I wear to dinner?"* The outfit appears on your figure.

| Tool | What the AI can do |
| --- | --- |
| `get_closet` | See your clothes, what is in the wash, when you last wore it, measurements, skin colour, style and city. No photos |
| `get_forecast` | Get the real forecast for a city, up to 15 days ahead |
| `save_outfit` | Suggest an outfit from your clothes. It appears in the app with **Undo** |
| `add_clothes` | Add clothes, for example from an order e-mail. Also with **Undo** |

It cannot delete anything, and it cannot spend your AI limit.

**Set it up.** It needs a deployed [Wearabouts server](../../server/README.md), because an AI chat cannot reach into your browser.

1. In Wearabouts, open the menu at the top right, then **Backup and sync**. Sign in to your server and turn on sync.
2. Press **Make a connector**. Copy the address and the key.
3. Add it to the AI app:
   - **Muse:** send the message that Wearabouts gives you. Muse builds a custom connector and asks for the key by itself.
   - **Apps with a header field:** address `https://<your server>/mcp`, header `Authorization: Bearer <key>`.
   - **Apps with only an address field:** use the third address, which holds the key. Treat it like a password.
4. **End the connector** in Wearabouts stops the key at once.

The code is [`server/src/mcp.mjs`](../../server/src/mcp.mjs). It speaks protocol revision 2026-07-28 and the older ones back to 2025-03-26, and is tested with the official MCP clients. It has no OAuth sign-in yet, so an app that accepts only OAuth cannot use it, and it is not in the public directory of any AI app.

## Privacy and safety

- No account, no advertising, no analytics, no cookies. [What leaves your device, and when](privacy.html).
- The menu shows what the app knows about you and the last 20 messages that it sent to an AI.
- "On me" uses only OpenAI and Google, with their safety filters unchanged. It first checks that the photo shows one dressed adult, and it refuses swimwear, underwear and uniforms.
- An AI key is kept unencrypted in your browser and goes only to its own service. Set a spending limit on it.
- A strict content policy lets only the app's own code run.

## How it is built

Plain HTML, CSS and JavaScript. No framework and no packages in the browser. The site is static, on GitHub Pages.

| Path | What it is |
| --- | --- |
| `js/app.js` | The page: tabs, panel, saving |
| `js/renderer.js` | The 3D figure and the cloth (WebGL 2) |
| `js/kits.js`, `logic.js`, `plan.js`, `deck.js`, `weather.js` | Garments and styles, colour and fit, outfits, shopping, weather |
| `js/board.js`, `bulk.js` | Reading clothes from photos |
| `js/face.js`, `tryon.js`, `tryprompt.js` | Your face on the figure, the outfit on your photo |
| `js/ai.js` | All AI services |
| `js/days.js`, `week.js`, `wear.js` | Several days, packing, diary; the screens for them; search, wash and sharing |
| `js/store.js`, `backup.js`, `merge.js`, `server.js` | Pictures in the browser, backup, joining two closets, sync |
| `sw.js`, `js/pwa.js` | Offline copy and updates |
| [`local/`](../../local/) | Wearabouts on your computer, with your ChatGPT plan |
| [`server/`](../../server/) | Optional Cloudflare Worker: shared AI, limits, sync, MCP connector |
| [`tests/`](../../tests/), [`server/test/`](../../server/test/) | Tests. The first run before every release |

## Run and test it

```sh
git clone https://github.com/vskrch/vskrch.github.io && cd vskrch.github.io
node local/wearabouts.mjs              # the app at http://127.0.0.1:1455/ (Node 22 or newer)
node --test tests/*.test.mjs           # tests of the app, the build, the local version and the connector
node scripts/build.mjs --offline       # the whole site into dist/
cd server && npm install && npm test   # tests of the server, no account needed
```

Found a problem? [Open an issue](https://github.com/vskrch/vskrch.github.io/issues). Issues are public, so leave personal photos out.

## Known limits

- Made for and tested in Chrome. Other browsers are not tested.
- The guess of a garment's type is wrong for about 2 in 10 photos. Some browsers cannot read HEIC photos.
- Measurements from a photo are estimates: within about 5 cm for one person in two, or 3 cm when you also give your weight.
- The face on the figure is a likeness on a standard head, not a scan.
- Trips use the forecast for the next 15 days, and the usual weather of the month after that. How formal an item is, is guessed from its type and name.
- The first visit loads about 0.85 MB, which takes some seconds on a slow phone.
- The app is in English.

## Licence and credits

- **Added in Wearabouts: [MIT](LICENSE.txt)**, copyright 2026 vskrch.
- **Original work:** Wearabouts is adapted from "Go Figure", a published page by another author. The original design, renderer, garment library, outfit rules and texts are that author's work, and the MIT licence does not cover them.
- **Data:** body estimates from a photo use the BodyM dataset (CC BY-NC 4.0), so that part is **not for commercial use**.
- The full list, with fonts, photos and datasets, is in [NOTICE.txt](NOTICE.txt).

ChatGPT, OpenRouter, Gemini, Muse, Claude and other names belong to their owners. Wearabouts is not made or endorsed by them.
