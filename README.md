# LLM Gateway

An API built with Node.js, Express and PostgreSQL. Send a prompt and the gateway picks one of two Gemini models, explains the choice and tracks usage for your key.

**Under development.** The API works today. I’m building a browser playground where you can follow a request step by step and try examples without a key.

## What works today

- Issue and revoke gateway keys while keeping the Gemini API key on the server.
- Route prompts using simple rules for code, debugging and multi-step tasks.
- Enforce per-key request limits, even when two requests compete for the last slot.
- Track token counts, estimated cost and failed attempts in PostgreSQL.

## Try it

[Check the hosted API](https://rentok-llm-gateway-yim0.onrender.com/health) without a key. This checks whether the server responds.

If you have a gateway key for the hosted API, run this in Bash or Git Bash.

```bash
BASE=https://rentok-llm-gateway-yim0.onrender.com
read -rsp 'Gateway key: ' GATEWAY_KEY
echo

curl -sS "$BASE/chat" \
  -H "Authorization: Bearer $GATEWAY_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"message":"What is SQL?"}'

curl -sS "$BASE/usage" -H "Authorization: Bearer $GATEWAY_KEY"
```

Try changing the prompt to `Optimize this query, then explain why.` Compare the routing score, reason and model in the two replies.

Each reserved request uses one attempt, even if Gemini times out. Once the key reaches its limit, chat returns `429`. You can still check usage.

## Run locally

Use Node.js 24 and an empty PostgreSQL database. From the repository root, run the following commands.

```bash
npm ci
cp .env.example .env
```

Set `DATABASE_URL` and `GEMINI_API_KEY` in your local `.env`, then create an owner.

```bash
npm run db:init
npm run user:create -- "Mira" mira@example.com
```

Replace `1` with the owner ID printed above. Save the gateway key when it appears. It’s shown only once.

```bash
npm run key:issue -- 1 "Demo" 10
npm start
```

In a second terminal, repeat the example with `BASE=http://localhost:3000` and your local gateway key.

Run `npm test` with a separate `TEST_DATABASE_URL` for the full suite. Tests use simulated Gemini replies.