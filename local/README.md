# Wearabouts with your ChatGPT plan

Runs Wearabouts on your own computer and uses the AI of your ChatGPT Plus or Pro plan: no API key, no extra bill.

```sh
git clone https://github.com/vskrch/vskrch.github.io && cd vskrch.github.io
node local/wearabouts.mjs        # Node 22 or newer, nothing to install
```

Open http://127.0.0.1:1455/ and press **AI**, then **Continue with ChatGPT**.

- It uses OpenAI's own [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) for open-source apps that run locally. It does not read your ChatGPT chats, cookies or web session.
- The sign-in is kept in `~/.wearabouts/chatgpt.json`, readable only by you. The page never sees it, and other computers and websites cannot reach the program.
- Use counts toward your ChatGPT plan. Set a limit for this app in the [ChatGPT usage settings](https://chatgpt.com/settings/usage).
- "On me" pictures are not part of the plan. They need an OpenAI or Gemini key.
- The closet here is separate from the one on the website. Move it with **Backup and sync**.

Why not on the public website? OpenAI gives the plan only to approved websites. The form is at https://developers.openai.com/siwc/request-client-id. After an approval the same button can be added there.
