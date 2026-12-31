# Wearabouts

**Tell it where you are going. See what to wear.**

Wearabouts is a free web app that dresses a 3D figure in the clothes you own. It reads the real forecast, picks an outfit from your closet, and shows it on a figure with your measurements, your skin colour and, if you like, your face. It installs like an app, works offline, and needs no account.

**Open it: https://wearabouts-app.vercel.app** (with sync and the MCP connector for your own AI app: no code and no account) or https://vskrch.github.io/wearabouts/ (Chrome recommended)

![The closet screen with an outfit on the 3D figure](../../assets/projects/wearabouts/cover.webp)

| | |
| --- | --- |
| Cost | Free. An AI is optional, and you connect your own |
| Account | None needed, also for sync and your own AI app. The shared AI of a server needs an invitation, or a 24-hour code by email where offered |
| Your data | In your browser, unless you turn on sync or ask an AI. [Privacy](privacy.html) |
| Works without AI | Yes: outfits, forecast, closet, colour and fit advice |
| Licence | MIT for everything added here. The original work belongs to its author. [Credits](NOTICE.txt) |

## Contents

[Features](#features) · [Connect an AI](#connect-an-ai) · [AI agents without a key](#ai-agents-without-a-key-mcp) · [Use your closet in Muse, ChatGPT or another AI chat](#use-your-closet-in-an-ai-chat-mcp-connector) · [Privacy](#privacy-and-safety) · [How it is built](#how-it-is-built) · [Run and test it](#run-and-test-it) · [Limits](#known-limits) · [Licence and credits](#licence-and-credits)

## Features

### Closet: what do I wear?

- Type a place or an event ("dinner in Lisbon in May", "work tomorrow in Ottawa"), or press Work, Dinner, A weekend walk or A wedding.
- For the next 16 days it uses the live forecast of Open-Meteo: temperature, how it feels, rain, snow and wind. For later dates it uses the usual weather of that month.
- When your closet has a whole outfit for the day, you get that first, made only of your own clothes.
- Each outfit says why each piece is there, how much of it you own, and who chose it: the app's own rules, or the AI that you connected.
- Change it: **Another outfit**, **Warmer** or **Cooler**, the next choice for a single piece, or words such as "different shoes".
- 12 styles, from Classic to Street and Evening. Keep up to 24 outfits, or keep one for today or a later day.

### Your clothes

- **Add up to 60 photos at once.** The app cuts each garment out of its photo on your device, reads its colours and guesses its type. You check one list, fix what is wrong and add everything with one press. Photos that look the same are marked.
- On 370 real test photos, 89 % were cut out cleanly, and the type was right for about 8 in 10. When the app is not sure, it says so. A connected AI can name the items for you.
- Or describe a piece in words. A closet holds up to 400 items.

- **Find things:** search by name, colour, cloth or kind, and filter by type, in the wash, stored, or not worn for 60 days.
- **In the wash:** outfits leave the item out until you press **All clean**.

### Shopping for an occasion

Write where you are going and that you want to shop ("dinner in Ottawa on Friday, shop for me"), or press **Shop for this** under an outfit. An AI finds what suits the occasion and what your closet lacks, and the products appear under **Picked for you** with their pictures, also in a strip in **My clothes**. In a test, when the owner of the website turned it on, press **Shop for me** (the first time **Join the beta test and shop**): an AI model at NVIDIA chooses from Shopify’s product search and, when the owner set it, Google’s shopping results, so also shops such as Myntra or Flipkart. The products appear in about a minute, with the discount when the shop names an old price, without a key or an account, a few times a day. An AI that you connected in the app searches inside it. Your own ChatGPT or Muse chat can do it instead, without a key, an account or a connection: **Ask ChatGPT to shop** or **Ask Muse to shop** opens the chat with the whole question, you copy its answer, and **Paste the answer** puts the products in the app. When that chat is connected to Wearabouts, the button gives it a short question instead: it reads your closet and sends the products by itself. You still send the question in the chat, because no other app can start ChatGPT or Muse. The products are suggestions; nothing is bought.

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
- **My face:** put your own face on the figure, with your skin and hair colour, and let the app work out your measurements from one full-body photo and your height. All of it happens on your device.
- **My photo:** see the outfit on your own photo. For adults only. Without a key, three ways: take one picture of you and the clothes to your own AI chat (ChatGPT, Gemini or Muse) and bring the result back; sign in once with OpenRouter; or enter an OpenAI or Google key. A connected OpenAI, Google or OpenRouter AI makes the picture with one press.
- A device without WebGL 2 shows a flat drawing instead.

### Fit and Colour

- Fit advice from your five measurements. It describes clothes and never judges a body.
- Which colours look good near your face, from your skin, hair, eye and lip colour. It uses the 159 colours of Sanzo Wada's *A Dictionary of Colour Combinations* (1933).
- A skin colour diary, to compare readings over time.

### Picked for you

Connect an AI, and it goes shopping for you, on any site you name.

- Type it where you ask for outfits (*"find a linen shirt for work on Zara"*, *"shoes from myntra.com"*), or open **Picked for you** from the menu or from **Shop for me**.
- Name shops or addresses, or leave it open. Add your country, a budget, your usual sizes and, if you like, a photo of yourself for colouring and style.
- The AI searches the web with your measurements, colours, style and closet in mind, and proposes products and outfits, also with things you own.
- **On the figure** shows a product or an outfit on your 3D figure. Point at a piece, or tap it, for its price, discount, shop and a link; **Labels** beside the figure shows all of them. **On my photo** makes a picture of you in it.
- **Add to wish list** saves it with its picture, price, size and shop, so you can try it on later with your own clothes. **Buy** opens that product's own page in the shop. **I bought it** moves it into your closet. **No** means: never again.
- **Let your Muse pick up requests.** Meta gives no way to start a task in Muse from outside, so it is the other way round. With Muse connected, press **Set it up in Muse** one time: Muse makes its own task that looks, for example every hour. Then **Ask Muse to shop** puts your request under **Waiting for Muse** instead of opening a tab, and the products appear by themselves. A request waits at most 3 days, five at most. Muse may ask you to allow it, and whether it can run such a task depends on Meta.
- **Found something yourself?** Paste the product's link under **Picked for you**, and it is on your wish list. On an Android phone with the app installed, use **Share → Wearabouts** in the shop's app or page. The name and colour come from the link; with a connected AI, a server or the version on your computer, also the price and picture from the shop's page, if the shop allows it.
- No shop, product or answer is built into the app. **A product is shown only when its link came out of the AI's own search**; everything else is dropped, and the app says how many. With Google Gemini, which names only the site, the AI has to open the page first.
- With a Wearabouts [server](../../server/) or the [version on your computer](../../local/), the app also reads the shop's own page to check price, picture and stock. A shop that does not let programs read its pages is not read, and the card says where its facts come from.
- No connected AI? Copy the question into any AI chat that can search the web, and paste the answer. Chats with the [connector](#use-your-closet-in-an-ai-chat-mcp-connector) can leave products there directly.

### Shop for me

- Name something you want to buy. The app shows kinds of it on your figure, you say Yes or No, and it writes a message that an AI chat can use to search real shops.

### Share

- **Share** makes a picture of the figure with the names of the clothes, to send or save. It is made on your device.

### Backup, sync and offline

- Save everything to one file and restore it, or add only its clothes. Your AI key and your face are never in it.
- Optional sync between devices, with a small [server](../../server/); it is off until you turn it on. Where the website is also the server, press **Turn on sync** under **Backup and sync**: no code, no account. The copy on the server is deleted after 30 days without use. **Use on another device** gives you a private link for the other device; it works like a password. With an access code or an invitation link, sign in with that instead, then turn sync on. Changes from two devices are joined, not overwritten.
- After the first visit it opens without a connection. A new version is installed whole or not at all.
- **Delete everything** removes it all, on the server too.

## Connect an AI

Nothing in the app is a stored or pretended AI answer. Without an AI, the app chooses by its own rules and says so. To connect one, press **AI** at the top right.

| AI | How | Who pays |
| --- | --- | --- |
| **ChatGPT plan** (Plus or Pro) | **Continue with ChatGPT**, in the [version on your own computer](../../local/) | Your ChatGPT plan |
| **OpenRouter** | **Continue with OpenRouter**, one sign-in for GPT, Gemini, Claude and many others | Your OpenRouter credit, also for pictures in “My photo” (about 7 US cents each, Google’s image model) |
| **OpenAI** | API key | Your OpenAI account |
| **Google Gemini** | API key | Your Google account |
| **Meta Muse** | API key from [dev.meta.ai](https://dev.meta.ai) | Your Meta account |
| **Claude** | API key | Your Anthropic account |
| **Shared AI** | Access code of a Wearabouts [server](../../server/) | The person who runs the server, with limits |
| **Any other AI** | Any OpenAI-compatible address, also a local model such as Ollama | Depends on it |

Adding another service takes one line in the list `P` at the top of [`js/ai.js`](js/ai.js), if it is OpenAI-compatible and allows calls from a browser.

"My photo" makes pictures with OpenAI, Gemini or OpenRouter (always Google's model there). With another AI, or none, use your own AI chat as above. If you sign in to OpenRouter from that box while another AI is connected, your AI stays and the OpenRouter key is kept only for pictures.

## AI agents without a key (MCP)

An agent that you already use can work in Wearabouts. All ways in share one set of tools, [`js/mcp.mjs`](js/mcp.mjs), and all are off until you turn them on under **Menu → AI agents**.

| Way in | For | What you need |
| --- | --- | --- |
| **The page itself (WebMCP)** | The AI agent of your browser | Chrome or Edge with WebMCP, a new technique that both run as a trial: turn on `chrome://flags/#enable-webmcp-testing`. For all visitors without the flag, the owner of the website adds an origin trial key in [`js/agents.js`](js/agents.js) |
| **On your computer** | Claude Code, Codex, Cursor and other agents | The [version on your computer](../../local/README.md#agents-on-your-computer-mcp) |
| **On the internet** | Meta Muse, ChatGPT and other chats | A Wearabouts server, see below |

With the page open, an agent has three more tools: `show_outfit` dresses the figure, `plan_days` plans a trip or a week, and `log_worn` writes into the diary. The page lists what agents did.

## Use your closet in an AI chat (MCP connector)

The other direction: an AI chat works with your Wearabouts closet. The repo has a connector for the [Model Context Protocol](https://modelcontextprotocol.io), so it works with **Meta Muse** (as a custom connector), **ChatGPT**, and other apps that can use an MCP server.

You can then ask, for example: *"Look at my Wearabouts closet and the weather in Ottawa on Friday. What should I wear to dinner?"* The outfit appears on your figure.

| Tool | What the AI can do |
| --- | --- |
| `get_closet` | See your clothes, what is in the wash, when you last wore it, measurements, skin colour, style and city. No photos |
| `get_forecast` | Get the real forecast for a city, up to 15 days ahead |
| `save_outfit` | Suggest an outfit from your clothes. It appears in the app with **Undo** |
| `pick_for_me` | Put products that it found in shops, with picture and link, under **Picked for you**, or on the wish list when you ask for that |
| `get_requests` | See the shopping requests that wait in your app: what you want, shops, country, budget and sizes |
| `close_request` | Close a waiting request when it found nothing, with one line that says why |
| `add_clothes` | Add clothes, for example from an order e-mail. Also with **Undo** |

It cannot delete anything, and it cannot spend your AI limit.

**Set it up.** It needs a deployed [Wearabouts server](../../server/README.md), because an AI chat cannot reach into your browser. You do not need an AI key.

1. In Wearabouts, open the menu at the top right, then **Backup and sync**. Press **Connect an AI app**, choose your app, and paste the address (`https://your-site/mcp`) into it. No code and no account.
2. The app opens Wearabouts, which says who asks and where you go back to. Press **Allow**.

On Allow, a copy of your closet (profile and pictures of your clothes) goes to the server and sync is turned on. The person who runs the server can read it. It is deleted after 30 days without use, or when you choose **Delete everything**. If you have an access code or an invitation link, you can sign in with that first. A server that does not offer copies without a code asks for one.

| App | Where the address goes |
| --- | --- |
| **ChatGPT** | A custom app (connector) with sign-in by OAuth. It needs developer mode in the settings on the web, and ChatGPT may ask before it saves something |
| **Claude** | A custom connector |
| **Muse** | A custom connector in muse.ai under Settings, Connectors, or a message that asks Muse to add it. Meta may change or limit this |
| **Claude Code** | `claude mcp add --transport http wearabouts https://your-site/mcp`, then `/mcp` to sign in |
| **Cursor** | `mcp.json`, with the address only |

**What an app gets after Allow:** your clothes, measurements, skin colour, style and city, never photos. It can suggest outfits and add clothes and products, all with **Undo**, and it cannot delete anything. **Backup and sync, Connected apps** lists each app with its address and when it was last used; **End** stops it.

ChatGPT, Claude and other apps that show cards draw the outfit as a card, where you can swap a piece and save it.

**Ask ChatGPT, Ask Muse.** When no AI is connected in the page and sync is on, an answer in **Style me** has these two buttons. ChatGPT opens with your question; for Muse the question is also copied, in case Muse does not fill it in. The outfit that the chat saves appears in Wearabouts.

**Apps that need a key.** Under **Other**, press **My app needs a key instead**; without a code, this first copies your closet to the server, as above. A key works like a password and is shown only once. **End the key** stops it. A server without sign-in (the Cloudflare one) offers only the key.

The code is [`js/mcp.mjs`](js/mcp.mjs). It speaks protocol revision 2026-07-28 and the older ones back to 2025-03-26. It is not in the public directory of any AI app, and the names of the menus in other apps change.

## Privacy and safety

- No account, no advertising, no analytics, no cookies. [What leaves your device, and when](privacy.html).
- The menu shows what the app knows about you and the last 20 messages that it sent to an AI.
- Your stylist learns from your thumbs, reasons and notes. They are saved with your profile (so also in your backup and sync). They leave your device only in a request that you start, to an AI or an AI chat that you connected. My profile lists each lesson, with “Forget”.
- "My photo" refuses swimwear, underwear and uniforms. A picture made by the app uses only OpenAI's or Google's image model (also through OpenRouter or a server), with their safety filters unchanged, and first checks that the photo shows one dressed adult. With "Use your AI chat", the app uploads nothing: you take the photo to the chat you choose, and that chat's own rules apply.
- An AI key is kept unencrypted in your browser and goes only to its own service. Set a spending limit on it.
- A strict content policy lets only the app's own code run.

## How it is built

Plain HTML, CSS and JavaScript. No framework and no packages in the browser. The site is static, on GitHub Pages.

| Path | What it is |
| --- | --- |
| `js/stylist.js`, `js/feedback.js` | What the stylist learns from your thumbs, and the buttons for it |
| `js/app.js` | The page: tabs, panel, saving |
| `js/renderer.js` | The 3D figure and the cloth (WebGL 2) |
| `js/kits.js`, `logic.js`, `plan.js`, `deck.js`, `weather.js` | Garments and styles, colour and fit, outfits, shopping, weather |
| `js/board.js`, `bulk.js` | Reading clothes from photos |
| `js/photos.js` | Photos of common clothes for the setup, loaded only there |
| `js/face.js`, `tryon.js`, `tryprompt.js` | Your face on the figure, the outfit on your photo |
| `js/shopkit.js`, `picks.js` | Picked for you: the search with each AI, the check of every product; the page for it |
| `js/ai.js` | All AI services |
| `js/mcp.mjs`, `agents.js` | The tools for AI agents, and the page as their tool box (WebMCP) |
| `js/days.js`, `week.js`, `wear.js` | Several days, packing, diary; the screens for them; search, wash and sharing |
| `js/store.js`, `backup.js`, `merge.js`, `server.js` | Pictures in the browser, backup, joining two closets, sync |
| `js/connect.js`, `card.html` | Allowing an AI app, “Ask ChatGPT” and “Ask Muse”; the outfit card shown inside an AI chat |
| `sw.js`, `js/pwa.js` | Offline copy and updates |
| [`local/`](../../local/) | Wearabouts on your computer, with your ChatGPT plan |
| [`server/`](../../server/) | Optional server for Vercel or Cloudflare: shared AI, limits, sync, MCP connector |
| [`tests/`](../../tests/), [`server/test/`](../../server/test/) | Tests. The first run before every release |

## Accessibility

- Everything works with the keyboard. The focus is always visible, stays inside an open window, and goes back to the button that opened it. **Ctrl+Z** (or Cmd+Z) takes back the last change while its message shows.
- A screen reader hears the outfit on the figure when it changes, and every short message. The 3D figure has a description in words.
- Text has a contrast of at least 4.5 to 1. The page works at 320 pixels wide (400% zoom), with wider text spacing, with reduced motion, and in the high contrast mode of Windows.
- Checked with axe-core for WCAG 2.2 A and AA on every screen, and by keyboard. Not yet tried with a real screen reader.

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
- Picked for you needs an AI that can search the web: ChatGPT, Gemini, Claude, Muse, OpenRouter, or a server. A local model cannot. A search takes a minute or two, and your AI provider bills it. Some shops keep AI searches out, so nothing is found there.
- Most shops do not let another website read their photos. The card then shows the photo, but the figure wears a drawing in the product's colour, unless you use a server or the version on your computer.
- Prices, sizes and stock change. The shop's page counts.
- Trips use the forecast for the next 15 days, and the usual weather of the month after that. How formal an item is, is guessed from its type and name.
- The first visit loads about 0.68 MB, which takes some seconds on a slow phone.
- The app is in English.

## Licence and credits

- **Added in Wearabouts: [MIT](LICENSE.txt)**, copyright 2026 vskrch.
- **Original work:** Wearabouts is adapted from "Go Figure", a published page by another author. The original design, renderer, garment library, outfit rules and texts are that author's work, and the MIT licence does not cover them.
- **Data:** body estimates from a photo use the BodyM dataset (CC BY-NC 4.0), so that part is **not for commercial use**.
- The full list, with fonts, photos and datasets, is in [NOTICE.txt](NOTICE.txt).

ChatGPT, OpenRouter, Gemini, Muse, Claude and other names belong to their owners. Wearabouts is not made or endorsed by them.
