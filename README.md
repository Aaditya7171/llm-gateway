# RentOk LLM Gateway

Send a message to Gemini with a gateway key. The gateway picks a model, enforces the key’s request limit and records estimated spend in PostgreSQL.

[Live health check](https://rentok-llm-gateway-yim0.onrender.com/health) · [Source code](https://github.com/Aaditya7171/llm_gateway) · [Decisions](./DECISIONS.md) · [AI log](./AI-LOG.md)

## Try the deployed gateway

A dedicated reviewer key with a 20-request budget is shared
privately with the submission. Use it as the Bearer token for
both `/chat` and `/usage`.
``` bash
gw_14e730945fad8b27a04c93997becd5cf93a593c2d05a71dc8ff619cafef57817
```

In Bash or Git Bash, paste your private `gw_` key when prompted. Each chat can use one attempt.

```bash
BASE=https://rentok-llm-gateway-yim0.onrender.com
read -rsp 'Gateway key: ' GATEWAY_KEY
echo
```

```bash
curl -sS -w '\n' "$BASE/chat" \
  -H "Authorization: Bearer $GATEWAY_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"message":"Debug this function:\n```js\nfunction add(a,b){return a-b}\n```"}'

curl -sS -w '\n' "$BASE/usage" -H "Authorization: Bearer $GATEWAY_KEY"
```

The code block and the request to debug it score **4** together. The gateway selects `gemini-helium`. For the economy tier, try `{"message":"What is SQL?"}`. It scores **0** and goes to `gemini-3.5-flash-lite`.

| Endpoint | What to expect |
| --- | --- |
| `GET /health` | Public. Checks that the server responds. It skips PostgreSQL and Gemini. |
| `POST /chat` | Send only `message` (1–4,000 characters after trimming). Returns the answer, model, routing reason and usage. Check `truncated` for a partial answer. |
| `GET /usage` | Shows this key’s used and remaining attempts, outcomes, tokens and estimated USD. If `unpriced` is positive, some costs are unknown. |

Both models share one budget. Bad input (`400`) and invalid keys (`401`) cost no attempts. Once reserved, a slot counts even if Gemini fails. At the limit, chat returns `429` and you can still read usage.

## Run locally

Use Node.js 24, npm and an empty PostgreSQL database. From the repository root, run `npm ci` and copy `.env.example` to `.env`. Set `DATABASE_URL` and `GEMINI_API_KEY` privately. Keep both out of Git.

```bash
npm run db:init
npm run user:create -- "Mira" mira@example.com
```

Replace `1` below with the **user ID** just printed. Save the gateway key when it appears. It’s shown only once.

```bash
npm run key:issue -- 1 "Demo" 10
npm start
```

In a second terminal, use the same curl example with `BASE=http://localhost:3000` and your local key.

Run `npm test` with a separate `TEST_DATABASE_URL` for the full suite. Without it, database tests are skipped. Tests use simulated Gemini replies.
