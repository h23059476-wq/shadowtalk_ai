---
title: Shadow-Core API
short_description: OpenAI-compatible API for Shadow-Core-1.7B (GGUF, CPU)
sdk: docker
app_port: 7860
pinned: false
---

# Shadow-Core-1.7B — OpenAI-compatible API

A Hugging Face Space that serves **Shadow-Core-1.7B** (the ShadowTalk on-device
GGUF, Q4_K_M) behind an **OpenAI-compatible REST API**, powered by llama.cpp's
`llama-server` on CPU. Any client that speaks the OpenAI schema — the official
Python/JS SDKs, LangChain, LlamaIndex, OpenWebUI, Cursor, curl — can point at
this Space and talk to the model.

The identity shield baked into the GGUF's chat template stays active here, so
the model answers with the same ShadowTalk identity as it does on-device.

## Base URL

After the Space builds, your endpoint base URL is:

```
https://<owner>-<space-name>.hf.space
```

(for a Space named `shadow-core-api` under `shadowtalkai`, that is
`https://shadowtalkai-shadow-core-api.hf.space`) — the exact URL is shown on
the Space page. OpenAI paths hang off `/v1`:

| Endpoint | Purpose |
| --- | --- |
| `POST /v1/chat/completions` | Chat completions (streaming with `"stream": true`) |
| `POST /v1/completions` | Raw text completions |
| `GET /v1/models` | List served models (reports `Shadow-Core-1.7B`) |
| `GET /health` | Liveness probe |
| `GET /` | Built-in chat UI for quick manual testing |

## Authentication (recommended)

The endpoint is open until you add a **Space Secret** named `LLAMA_API_KEY`
(Settings → Variables and secrets). Once set, every request must send:

```
Authorization: Bearer <your-LLAMA_API_KEY>
```

The value can be any string you choose; clients then pass it as the OpenAI
`api_key`. Changing the secret restarts the Space.

## Quickstart (curl)

```bash
BASE_URL="https://shadowtalkai-shadow-core-api.hf.space"   # replace with your Space URL
API_KEY=""                                                  # or your LLAMA_API_KEY value

curl "$BASE_URL/v1/chat/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $API_KEY" \
  -d '{
    "model": "Shadow-Core-1.7B",
    "messages": [
      {"role": "user", "content": "Explain what an OPFS cache is in one paragraph."}
    ],
    "temperature": 0.7,
    "max_tokens": 512
  }'
```

Streaming (`text/event-stream` chunks, OpenAI delta format):

```bash
curl -N "$BASE_URL/v1/chat/completions" \
  -H "Content-Type: application/json" \
  -d '{"model": "Shadow-Core-1.7B", "messages": [{"role": "user", "content": "hi"}], "stream": true}'
```

## Python (official OpenAI SDK)

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://shadowtalkai-shadow-core-api.hf.space/v1",  # your Space URL + /v1
    api_key="local",  # replace with your LLAMA_API_KEY value if the secret is set
)

resp = client.chat.completions.create(
    model="Shadow-Core-1.7B",
    messages=[{"role": "user", "content": "Write a haiku about offline AI."}],
    extra_body={"chat_template_kwargs": {"enable_thinking": False}},
)
print(resp.choices[0].message.content)
```

## JavaScript / TypeScript (official OpenAI SDK)

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "https://shadowtalkai-shadow-core-api.hf.space/v1", // your Space URL + /v1
  apiKey: "local", // replace with your LLAMA_API_KEY value if the secret is set
});

const stream = await client.chat.completions.create({
  model: "Shadow-Core-1.7B",
  messages: [{ role: "user", content: "Give me three app ideas." }],
  stream: true,
  // @ts-expect-error extra OpenAI-compatible body field accepted by llama-server
  chat_template_kwargs: { enable_thinking: false },
});

for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta?.content ?? "");
}
```

## Controlling thinking mode

Shadow-Core-1.7B is trained with controllable reasoning
(`enable_thinking`), matching the toggle in the ShadowTalk client:

```jsonc
// fast answer (default here) — the template renders the instant empty-think prefix
"chat_template_kwargs": {"enable_thinking": false}

// deliberate answer — the model reasons before replying
"chat_template_kwargs": {"enable_thinking": true}
```

With thinking enabled the server runs with `--reasoning-format deepseek`, so
reasoning arrives in the OpenAI-style `message.reasoning_content` field while
`message.content` keeps only the final answer. Omitting the field leaves the
server default (fast).

## Limits and tuning

- **Free CPU tier (2 vCPU)** generates roughly a few tokens per second — great
  for demos and integration testing. For real traffic, switch the Space
  hardware to CPU Upgrade (8 vCPU) in Settings and raise `--threads` in the
  Dockerfile `CMD` to match.
- Requests are queued and served one generation at a time per slot; concurrent
  callers wait rather than fail.
- After 48 hours without traffic a free Space sleeps; the next request pays a
  cold start of roughly a minute (image is cached, only the model loads).
- Context is 4096 tokens, same as the on-device client. Raise `--ctx-size` in
  the Dockerfile `CMD` if your integration needs longer conversations.
- The ~1.0 GB GGUF is downloaded from the Hub during the image build, so the
  first build takes a few minutes; later rebuilds are incremental.

## How this Space is deployed

The Space source lives in the ShadowTalk repo under [`hf-space/`](https://github.com/h23059476-wq/shadowtalk_ai/tree/main/hf-space)
(two files: this `README.md` and a `Dockerfile`). A GitHub Action
(`sync-hf-space.yml`) mirrors that folder to this Space whenever it changes —
no manual uploads. The Action stays dormant until a repo secret `HF_TOKEN`
(with write access to this Space) is added; the target Space can be overridden
with the repo variable `HF_SPACE_ID`.
