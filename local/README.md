# Wearabouts with your ChatGPT plan

Runs Wearabouts on your own computer and uses the AI of your ChatGPT Plus or Pro plan: no API key, no extra bill.

```sh
git clone https://github.com/vskrch/vskrch.github.io && cd vskrch.github.io
node local/wearabouts.mjs        # Node 22 or newer, nothing to install
```

Open http://127.0.0.1:1455/ and press **AI**, then **Continue with ChatGPT**.

- It uses OpenAI's own [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) for open-source apps that run locally. It does not read your ChatGPT chats, cookies or web session.
- The sign-in is kept in `~/.wearabouts/chatgpt.json`, readable only by you. The page never sees it, and other computers and websites cannot reach the program.
- **Picked for you** works with the plan too: ChatGPT searches the shops that you name, and this program reads the shops' own pages to check price, picture and stock. It reads public https addresses only, and a shop that says no is not read.
- Use counts toward your ChatGPT plan. Set a limit for this app in the [ChatGPT usage settings](https://chatgpt.com/settings/usage).
- "My photo" pictures are not part of the plan. They need an OpenAI or Gemini key.
- The closet here is separate from the one on the website. Move it with **Backup and sync**.

## Agents on your computer (MCP)

Any agent that can use an MCP server, such as Claude Code, Codex or Cursor, can work in the open page: look at the closet and the weather, dress the figure, plan a trip, pick products and add clothes. No API key is needed.

1. Open http://127.0.0.1:1455/, then the menu, **AI agents**, and turn on **On this computer**.
2. Copy what the page shows. For Claude Code that is `claude mcp add --transport http wearabouts <address>`. Other apps take the address (streamable HTTP), or the command `node local/wearabouts.mjs --agent <address>` when they start a program (stdio).
3. Keep the page open while the agent works. You see each step, and can undo what it adds.

The address works only on this computer, only with its key, and only while the page is open. Websites cannot use it. Turning it off makes the key useless.

## Why not on the public website?

Why does the ChatGPT plan not work on the public website? OpenAI gives the plan only to approved websites. The form is at https://developers.openai.com/siwc/request-client-id. After an approval the same button can be added there.
