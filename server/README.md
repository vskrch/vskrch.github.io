# Wearabouts server

Optional. It gives the people you invite AI answers and outfit pictures with one key that only the server knows, and keeps a closet the same on several devices.

| Part | What it does |
| --- | --- |
| Access codes | One per person, random, stored only as a hash. Removing a person stops the code at once. |
| Limits | Dollars per person and for everybody, per calendar month (UTC), and 20 requests a minute. The highest possible cost is set aside before each request, then corrected to the real token use. A picture counts as `IMAGE_PRICE`. |
| Pictures | OpenAI or Google only, with their safety filters unchanged. The photo is checked first: one person, clearly adult, dressed. The server writes the prompt, not the page. Photos are not stored. |
| Shop search | “Picked for you”: the AI searches the web with the tool of its provider. Each search counts as `SEARCH_PRICE`, a fixed amount that you set, because nobody knows before how many pages it reads. Empty: no search. |
| Shop pages | Reads one product page or picture for a signed-in person, at most 60 a minute, to check the price and stock and to show the picture on the figure. Public https addresses only, under its own name, and a shop that says no is not read. |
| MCP connector | Lets an AI chat such as Meta Muse or ChatGPT read the closet of a person and leave suggestions. Each person makes a key of their own in the app and can end it there. See [the app's README](../public/wearabouts/README.md#use-your-closet-in-an-ai-chat-mcp-connector). |
| Sign-in for AI apps | ChatGPT, Claude, Muse and others can connect by signing in instead of with a key: the person gives the app the address `<site>/mcp` and allows it on the page. Only with the Postgres store (Vercel or Node), not on the Cloudflare Worker. See [below](#how-sign-in-works). |
| Sync | One private store per person. You, the owner, can technically read it. |

Also set a hard spending limit at the AI provider. This one counts with the prices that you enter.

## How sign-in works

The server is an OAuth 2.1 authorization server for its own `/mcp`. An app finds it from the 401 of `/mcp` (`/.well-known/oauth-protected-resource/mcp`, then `/.well-known/oauth-authorization-server`), registers itself at `/oauth/register`, and opens `/oauth/v1.0/authorize` with PKCE (S256). The server sends the person to the page (`/?connect=<id>`), where they see the name and host of the app and allow it or not. The app exchanges the code at `/oauth/token` for an access token (1 hour) and a refresh token (60 days, renewed with each use, a new one every time). The tokens work for `/mcp` only: they cannot spend money or read the account. Only hashes are stored. A refresh token or code that is used twice ends the connection, except for a repeat within a minute. The person can end each app on the page, and removing a person ends all of them.

An app that shows cards (MCP Apps) also shows an idea from the `try_outfit` tool as a picture card (`public/wearabouts/card.html`).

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
