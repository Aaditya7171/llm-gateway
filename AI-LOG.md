# How I used AI

## Tools

I used ChatGPT to compare providers and work through failure cases. Codex (GPT-6) generated much of the JavaScript, SQL and tests, ran checks and helped edit the docs. The gateway calls Gemini 3.5 Flash-Lite and Gemini Helium at runtime.

## Where AI was wrong

AI suggested that an update returning no rows meant the key was out of attempts. Reading the [query](./budget.js), I noticed it also checks whether the key is active. A key revoked just after authentication would give the same result.

A second lookup distinguishes an exhausted key (`429`) from a missing or revoked one (`401`). The [budget tests](./test/budget.test.js) cover all three cases.

## What I overrode

The first version Codex wrote allowed three retries and refunded failed attempts. I questioned what would happen during an outage. One request could make four provider calls and still leave the caller’s entire budget intact.

I chose to count each reservation and [remove automatic retries](./chat.js). A caller can now lose an attempt during an outage, but each slot allows at most one provider call. When Codex simulated repeated `503` errors, both versions returned the same status. The [provider call count](./test/retry.test.js) fell from four to one.

## How I checked the code

I asked Codex to discuss design changes with me before implementing them. All 45 tests passed with PostgreSQL and simulated Gemini replies.

- **Secrets.** The tests check that [only the key digest is stored](./test/database.test.js) and that [Gemini receives the server credential](./test/gemini.test.js) without the caller’s Bearer header.
- **Last available slot.** Two requests raced for one slot. One succeeded, one got `429`, and the provider ran once.
- **Failed database write.** A [test](./test/budget.test.js) made the fake provider return an answer with a negative token count. PostgreSQL rejected the update. The gateway returned `503`, kept the attempt counted and left the row `pending`. It never repeated the call.

I also sent the README’s debugging prompt to the deployed gateway in Postman. It returned `200` and selected `gemini-helium` with a routing score of 4.

## What I learned

I asked how the output limit works and learned that [thinking tokens share the cap](https://aistudio.google.com/docs/thinking#token-limits). The [cost test](./test/cost.test.js) shows why that matters. With 100 input, 50 answer and 10 thinking tokens, output is 60. Using the total of 160 as output would count the input twice.
