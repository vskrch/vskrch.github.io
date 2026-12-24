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
| Sync | One private store per person. You, the owner, can technically read it. |

Also set a hard spending limit at the AI provider. This one counts with the prices that you enter.

## Set up (about 15 minutes)

You need a Cloudflare account and Node 22 or newer.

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
