# Design decisions

A budget is only useful if the component enforcing it can
actually prevent the expense.

A caller could skip a local check, use an outdated counter or
send multiple requests concurrently. Even two correctly
implemented clients could both believe they have the last
available attempt.

The gateway holds the provider credential and checks a shared
PostgreSQL counter before forwarding a request. This gives us
one place to enforce the limit across all callers.

## One request, end to end

```mermaid
flowchart TD
    A[Client] --> B[Authenticate gateway key]
    B -->|Invalid key| C[401 Unauthorized]
    B -->|Valid key| D[Validate message]
    D -->|Invalid input| E[400 Bad Request]
    D --> F[Select model]
    F --> G[Reserve budget and create pending usage]
    G -->|Exhausted| H[429 Limit reached]
    G -->|Reserved| I[Call selected Gemini model]
    I -->|Success| J[Calculate estimated cost]
    I -->|Failure or timeout| K[Record failure]
    J --> L[Finalize usage in PostgreSQL]
    K --> L
    L --> M[Return response or error]
```

1. [Authenticate](./auth.js) the Bearer key by its SHA-256 digest. [Validate](./chat.js) the message.
2. [Choose a model](./router.js), then [reserve one attempt](./budget.js). If the key has no slots left, stop here. Otherwise, the pending row records the key ID, model and timestamp.
3. [Call Gemini](./gemini.js) once. [Estimate cost](./cost.js) from the reported tokens and the selected model’s rates.
4. Save the outcome and available usage before returning the answer or an error.

## Five decisions

### 1. Enforce the budget at the gateway

Two clients sharing a key can both think they have the last slot. A caller can also skip a local check. The gateway sees every request and controls the provider credential.

I chose attempts over a dollar cap because I can reserve one before I know the answer length. A short reply and a long one use the same allowance, so spend can vary. I multiply input and output counts by their separate [rates per million tokens](./models.js). Output includes thinking tokens. This gives a list-price estimate even on the free tier. Missing costs stay unknown.

### 2. Reserve the last slot in one SQL statement

I considered `SELECT FOR UPDATE` in an explicit transaction. A [conditional update](./budget.js) checks the limit and increments the counter in one step. Only the winning update returns an ID for the usage insert. If that insert fails, the increment rolls back too.

At [Read Committed](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED), a competing update waits and rechecks the limit after the first commits. Requests for the same key can briefly queue, but the lock is released before Gemini is called. The [last-slot test](./test/budget.test.js) gets one `200`, one `429` and exactly one provider call.

### 3. Stop after one provider call
### 3. Fail fast when the provider is unavailable

I considered automatic retries, switching to another model and
returning an error immediately.

My first implementation allowed three retries. This meant one
reserved attempt could trigger four provider calls. Switching
models would also make the final cost less predictable.

I chose to make one provider call per reservation and let the
caller decide whether to try again. The tradeoff is that some
temporary failures reach the caller even when a retry might
have succeeded.

The gateway returns 503 for provider throttling or temporary
unavailability, 504 for timeouts and 502 for unusable responses.
A 429 is reserved for an exhausted gateway key.

### 4. Save usage before returning text

Streaming would show text sooner. I chose one JSON response so I can check how generation ended. A capped reply with usable text returns `200` and `truncated: true`. Empty or blocked output returns `502`.

Waiting for the database write adds latency, but an immediate `GET /usage` reflects the result. Queued logging could leave it out temporarily.

### 5. Route with local rules

Length alone would overprice long summaries. Asking an LLM to classify each prompt would add another call.

The [router](./router.js) counts each signal once.

| Points | Signals |
| --- | --- |
| 1 each | Over 1,000 characters · Multiple tasks |
| 2 each | Fenced code · Debugging or optimization · Architecture or reasoning |

Helium needs at least three points, so no single signal can trigger the more expensive call. Other prompts go to Flash-Lite. These English rules can miss short or multilingual requests.

I switched the capable tier to Helium after Gemini 3.8 Flash and Hydrogen returned capacity errors in direct checks. Helium answered the test prompt, though that says little about reliability under load.

## The choice I’m least sure about

**Should a timeout cost an attempt?** Refunding feels fair when the caller got nothing. But Gemini may have done the work, and [failed requests can consume quota](https://ai.google.dev/gemini-api/docs/billing). I count every committed reservation. During an outage a caller could use up a key without receiving an answer.

## What I left out and what I’d fix next

I kept key management in the CLI to avoid adding logins. I skipped caching because I had no evidence that prompts would repeat.

A crash before dispatch and a failed write after Gemini replies can both leave a row marked `pending`. With another week I’d flag stale rows and add idempotency keys so a caller could check an earlier attempt without starting another generation.
