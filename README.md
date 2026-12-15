# UnoRouter for RisuAI

A RisuAI plugin (API 3.0) that adds [UnoRouter](https://unorouter.com) as a provider. UnoRouter is an OpenAI compatible gateway with 280+ models behind one key. Models ending in `:free` cost nothing, and `free-auto` picks whichever free model has room right now.

## Install

1. Create a key at https://unorouter.com/en/token. Keys start with `sk-`.
2. Download `unorouter.js` from this repository.
3. In RisuAI open Settings, then Plugins, and import `unorouter.js`. Confirm the import prompt.
4. Paste your key into the plugin's `api_key` field.
5. Open Settings, then Chat Bot, and pick a model from the Plugins group, for example `UnoRouter: free-auto`.
6. Send a message. RisuAI asks once whether the plugin may act as a provider. Answer yes.

## Settings

| Argument | Meaning |
| --- | --- |
| `api_key` | Your UnoRouter key. |
| `models` | Empty or `free` lists `free-auto` plus every free model. `all` lists every chat model. A comma separated list such as `free-auto, claude-sonnet-5-5, kimi-k3` lists exactly those. |
| `disable_streaming` | `1` waits for the full reply. `0` (default) streams tokens as they arrive. |

RisuAI checks this repository for new versions of the plugin.

The model list comes from `https://api.unorouter.com/v1/models` when the plugin loads. Reload the plugin (or RisuAI) after changing `models`. If the list cannot be fetched the plugin falls back to a short built in list.

## Notes

* Free models allow about one request per minute per model per account. When one is busy, `free-auto` or another free model usually answers.
* Reasoning text from thinking models is shown inside RisuAI's collapsible thoughts block.
* Temperature, top p, frequency penalty, presence penalty and max tokens are passed from your RisuAI preset.
* Images are not sent. Use a built in RisuAI provider for image input.

## Links

* Models and prices at https://unorouter.com/models
* Docs at https://unorouter.com/docs
