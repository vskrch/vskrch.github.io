# Wearabouts server

Optional. It gives the people you invite AI answers and outfit pictures with one key that only the server knows, keeps a closet the same on several devices, and lets anyone connect their own AI app to their closet without a code.

| Part | What it does |
| --- | --- |
| Access codes | One per person, random, stored only as a hash. Removing a person stops the code at once. |
| Own copies | Not on the Cloudflare Worker: anyone can connect their own AI app, or turn on sync, without a code, an email or an account. The copy ends 30 days after its last use. See [below](#own-copies-without-a-code). |
| Sign-up by email | Optional, not on the Cloudflare Worker: anyone who enters an email address gets a code that works 24 hours. See [below](#sign-up-by-email). |
| Limits | Dollars per person and for everybody, per calendar month (UTC), and 20 requests a minute. The highest possible cost is set aside before each request, then corrected to the real token use. A picture counts as `IMAGE_PRICE`. |
| Pictures | OpenAI or Google only, with their safety filters unchanged. The photo is checked first: one person, clearly adult, dressed. The server writes the prompt, not the page. Photos are not stored. |
| Shop search | “Picked for you”: the AI searches the web with the tool of its provider. Each search counts as `SEARCH_PRICE`, a fixed amount that you set, because nobody knows before how many pages it reads. Empty: no search. |
| Shop pages | Reads one product page or picture for a signed-in person, at most 60 a minute (40 for an own copy), and for a visitor of the app with no account (40 a minute and 400 in 24 hours for one IP address, `SHOP_VISITS` for all), to check the price and stock and to show the picture on the figure. Public https addresses only, under its own name, and a shop that says no is not read. |
| MCP connector | Lets an AI chat such as Meta Muse or ChatGPT read the closet of a person and leave suggestions. Each person makes a key of their own in the app and can end it there. See [the app's README](../public/wearabouts/README.md#use-your-closet-in-an-ai-chat-mcp-connector). |
| Sign-in for AI apps | ChatGPT, Claude, Muse and others can connect by signing in instead of with a key: the person gives the app the address `<site>/mcp` and allows it on the page. Only with the Postgres store (Vercel or Node), not on the Cloudflare Worker. See [below](#how-sign-in-works). |
| Sync | One private store per person. You, the owner, can technically read it. |

Also set a hard spending limit at the AI provider. This one counts with the prices that you enter.

## How sign-in works

The server is an OAuth 2.1 authorization server for its own `/mcp`. An app finds it from the 401 of `/mcp` (`/.well-known/oauth-protected-resource/mcp`, then `/.well-known/oauth-authorization-server`), registers itself at `/oauth/register`, and opens `/oauth/v1.0/authorize` with PKCE (S256). The server sends the person to the page (`/?connect=<id>`), where they see the name and host of the app and allow it or not. The app exchanges the code at `/oauth/token` for an access token (1 hour) and a refresh token (60 days, renewed with each use, a new one every time). The tokens work for `/mcp` only: they cannot spend money or read the account. Only hashes are stored. A refresh token or code that is used twice ends the connection, except for a repeat within a minute. The person can end each app on the page, and removing a person ends all of them.

An app that shows cards (MCP Apps) also shows an idea from the `try_outfit` tool as a picture card (`public/wearabouts/card.html`).

## Own copies, without a code

Someone who brings their own AI needs no invitation: they give the AI app the address `<site>/mcp`, Wearabouts opens, and they press **Allow**. The page then asks the server for a code of its own (`POST /v1/start`), which the person never has to type, and copies the closet to it. **Turn on sync** does the same without an AI app. These are guests (name `Guest`, no shared AI). It is **on by default** with the Postgres store (Vercel or Node) and an `ADMIN_TOKEN` of at least 24 characters; it needs no mail.

| Setting | What it is |
| --- | --- |
| `SHOP_VISITS` | Shop pages and pictures read for visitors with no account, in any 24 hours, for all together. Empty or not a number of 0 or more: 5000. **0 turns it off.** |
| `START_LIMIT` | New copies in any 24 hours for the whole server. Empty or not a number of 0 or more: 200. **0 turns it off.** |
| `START_PER_IP` | New copies in any 24 hours for one IP address (a home or an office shares one). Empty or not a number of 0 or more: 5. To turn new copies off, set `START_LIMIT` to 0, not this. |
| `MAX_DB_MB` | Above this size of the database (1 MB = 1,000,000 bytes; default 400) no new copy is made, and an own copy takes no picture that is longer than the one it replaces. 50 MB above it, guests can also add nothing else. Keep it at least 60 MB below the storage of your database plan. Deleted rows do not always make the database smaller at once: run `VACUUM FULL` on it when it stays full. |

### The website shops by itself

A test, for testing only (an educational proof of concept). With `NIM_API_KEY` and `FIND_CODE` set, **Shop for me** searches inside Wearabouts, in the browsers where you turned it on. With `FIND_OPEN=1` everybody who opens your website can join as a beta tester, with no key and no code: the button says **Join the beta test and shop** the first time.

The server asks a model at [NVIDIA NIM](https://build.nvidia.com) for the searches, runs them in Shopify's product search (no key; shops that are not in it, such as large chains, are not found) and, with `SERPER_KEY`, also in Google's shopping results through [Serper](https://serper.dev), and asks the model to choose. It needs what the own copies need (Postgres and an `ADMIN_TOKEN`), and works only from the website of the server itself. NVIDIA may keep what it gets and use it to improve its products, and allows no personal data, so no name, measurements, photo, notes or colour of skin, hair or eyes is sent.

**NVIDIA's trial terms allow the free key for internal testing and evaluation only, not production. Without `FIND_OPEN` only you use it, with your `FIND_CODE`. `FIND_OPEN=1` lets other people use your key: that is your decision, and a public or production use needs an NVIDIA subscription.**

**Serper.** Each search costs 2 of your Serper credits. One press sends at most 7 searches, or at most 14 when the person names shops, and never one of them twice. When Serper says that the key or the credit is no good (400, 401, 402, 403, 429), it is not asked for 10 minutes (kept in memory, for each instance) and Shopify is used alone. Google gives an old price for some products only, and its link leads to the shop through Google.

To turn it on in your browser:

1. Make a code with `openssl rand -hex 24`, and set it as `FIND_CODE` on the server.
2. Open `https://<your site>/#shop=<code>` one time in each browser where you want it. The page keeps the code in that browser only and takes it out of the address bar. **Delete everything** removes it there. A new `FIND_CODE` turns all old links off.

| Setting | What it is |
| --- | --- |
| `NIM_API_KEY` | Your key at NVIDIA. Keep it secret. Empty: off, and people use their own AI. |
| `FIND_CODE` | Your own code, at least 24 characters (see above). Empty or shorter: off. |
| `FIND_MODEL` | Optional. Models, separated by commas, best first: the ladder below. Empty: `nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-super-vl-120b-a12b,qwen/qwen4-35b-a3b,nvidia/nemotron-3.5-lightning-30b-a3b,z-ai/glm-5.3-flash,moonshotai/kimi-k3.1-pro`. |
| `FIND_OPEN` | `1`: visitors of your website can join the beta test. Anything else: only your code works. |
| `SERPER_KEY` | Optional. Your key at Serper, for Google's shopping results. Keep it secret. |
| `FIND_LIMIT` | Searches in any 24 hours for all together. Empty or not a number of 0 or more: 40. **0 turns it off.** 10 of them are kept for you: visitors stop at `FIND_LIMIT` − 10, and with 10 or fewer it is closed to them. |
| `FIND_PER_IP` | Searches in any 24 hours for one IP address of a visitor. Empty or not a number of 0 or more: 10. Yours, with the code, are not counted for your address. |

`MONTH_LIMIT` does not count these searches.

**The ladder of models.** The first model is asked. When it has not answered after 10 s (15 s for the second question, the choice), the next one starts beside it; when one fails, the next starts at once. The first usable answer wins and the others are stopped. When all have failed, those that were busy, broken or unreadable are asked once more. A refused key stops it all. A model that failed or was overtaken goes to the end of the ladder for 10 minutes (kept in memory, for each instance of the server). The searches have 60 s, the choice 105 s, all together 170 s. When no model makes the choice, the first products of each search are shown, and the page says so.

**Limits.** In any 24 hours `START_PER_IP` new copies for one IP address and `START_LIMIT` for the server. Each holds at most 8,000,000 characters of pictures (the profile is limited as for everybody) and reads at most 40 shop pages a minute.

**How it ends.** Each accepted use (its code, a connector key, a connected AI app) moves the end to 30 days from then; it is written at most about once a day. After 30 days without use everything of it is refused at once, and the rows are removed by the next sweep (a new copy or sign-up, or the daily cron). The person can remove it at once with **Delete the server copy** or **Delete everything** (`DELETE /v1/me`). You see them as `own`, with their end, in `GET /admin/people`, can remove one, and can read what they hold.

**What is stored:** the closet, what connected apps need, hashes of the code, keys and tokens, and for the limits a keyed hash of the IP address until a sweep after 24 hours. No name, address or email.

**Turn it off:** set `START_LIMIT` to `0` and deploy again. No new copy is made; those that exist go on until they end, or until you remove them.

## Sign-up by email

With a way to send mail, anyone can enter an email address and gets one code by email. The code opens a temporary guest of their own (name `Guest`) for 24 hours from the request, on several devices. It is off until you set it up, and it needs the Postgres store (Vercel or Node) and an `ADMIN_TOKEN` of at least 24 characters.

| Setting | What it is |
| --- | --- |
| `SMTP_URL` | The mail server, such as `smtps://you%40gmail.com:apppassword@smtp.gmail.com:465`. Write `@` in the user name as `%40`, and encode other special characters of the password the same way. With `smtp://`, TLS (STARTTLS) is required, except to this computer. A value that cannot be read turns sign-up off, with one line in the log. |
| `MAIL_FROM` | The sender, such as `Wearabouts <you@gmail.com>`. Empty: the user name of `SMTP_URL`. |
| `SIGNUP_LIMIT` | US dollars of shared AI for each guest in a month. Empty, 0 or not a number: guests get no AI from your key. |

With Gmail: turn on 2-Step Verification in the Google account, make an [app password](https://myaccount.google.com/apppasswords), and use it (without spaces) in `SMTP_URL`. Gmail has its own limit of messages a day, and keeps a copy of each message, with the address and the code, in **Sent**: delete those, or use a mail service that keeps none.

```sh
npx vercel env add SMTP_URL production --sensitive
npx vercel env add MAIL_FROM production
npx vercel deploy --prod
```

**Limits.** In any 24 hours: 3 codes for one address, 10 for one IP address and 100 for the server. `+tags` and dots in an address count as different addresses. A guest can use everything that an invited person can, within `SIGNUP_LIMIT` for the AI, also the reading of shop pages.

**How it ends.** After 24 hours the code, connector keys and connected apps of the guest are refused at once. Their rows (closet and pictures too) are removed by the next sweep: on every sign-up, and daily by the cron in `vercel.json` (`GET /v1/sweep`), so at most about a day later. On another host, call `/v1/sweep` once a day yourself. What a guest spent stays until the month is over, because `MONTH_LIMIT` needs it. The address is never stored or logged; for the limits, keyed hashes of the address and the IP address are kept until a sweep after 24 hours. You see guests with their end in `npm run people -- list` (`GET /admin/people`) and can remove one.

**On your own host** (not Vercel), your proxy must set `x-real-ip` to the address of the visitor and pass only your own host name: the limit per IP reads that header, and the link in the email is made from the host of the request.

**Before you go back to an older version** of the server, remove the guests, the own copies too: older code does not know that they end, or that their end moves.

## Set up on Vercel

The app and this server on one address, with the data in Postgres. One project of the repository root: `vercel.json` builds the app (`scripts/vercel.mjs`) and sends `/v1/*`, `/admin/*`, `/mcp`, `/health`, `/oauth/*` and `/.well-known/oauth-*` to `api/index.mjs`.

```sh
npm install                                # in the root of the repository
npx vercel link
npx vercel integration add neon            # a Postgres database; sets DATABASE_URL
openssl rand -base64 32                    # keep it: this is the admin token
npx vercel env add ADMIN_TOKEN production --sensitive
npx vercel env add MONTH_LIMIT production  # US dollars for everybody together in a month, such as 10
npx vercel deploy --prod
```

Sync and the MCP connector work with that. For the shared AI, also set `AI_KEY`, `AI_PROVIDER`, `AI_MODEL`, `PRICE_IN` and `PRICE_OUT`, and what you want of `IMAGE_PROVIDER`, `IMAGE_PRICE`, `IMAGE_KEY` and `SEARCH_PRICE` (the table of `wrangler.jsonc` explains each), then deploy again. `ORIGIN` lists other websites that may use the server; its own address always may.

Invite people as below, with `GF_SERVER=https://<your site>` and `GF_PAGE=https://<your site>/`. `/health` answers 200 when the database does. The tables are made at the first request; a later change of them needs its own step. A request can hold at most 4.5 MB on Vercel.

## Set up on Cloudflare (about 15 minutes)

You need a Cloudflare account and Node 22 or newer. `npm test` also starts a temporary Postgres for the tests of the Vercel version (run `npm install` in the root of the repository first).

```sh
cd server
npm install
npm test                                   # local, no account and no key needed
npx wrangler login
```

1. In `wrangler.jsonc`, set `AI_PROVIDER`, `AI_MODEL`, `PRICE_IN`, `PRICE_OUT` and `MONTH_LIMIT`. For pictures, also `IMAGE_PROVIDER` and `IMAGE_PRICE`. For shop searches, also `SEARCH_PRICE`. Without the prices the server refuses to spend anything.
2. Set the secrets. Each command asks for the value:

```sh
npx wrangler secret put ADMIN_TOKEN        # make one with: openssl rand -base64 32
npx wrangler secret put AI_KEY
npx wrangler secret put IMAGE_KEY          # only when the pictures come from another provider
npx wrangler deploy                        # prints the address
```

3. Invite people:

```sh
export GF_SERVER=https://wearabouts.<you>.workers.dev
read -rs GF_ADMIN && export GF_ADMIN       # paste the admin token
npm run people -- add "Me" 5               # 5 dollars a month; prints an invitation link once
npm run people -- list
npm run people -- remove <id>
```

Opening the link signs that person in. Sync is off until they turn it on under **Backup and sync**.
