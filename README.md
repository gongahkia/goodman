[![](https://img.shields.io/badge/goodman_1.0.0-passing-green)](https://github.com/gongahkia/goodman/releases/tag/1.0.0)
![](https://github.com/gongahkia/goodman/actions/workflows/ci.yml/badge.svg)

# `Goodman`

<div align="center">
    <img src="./asset/logo/me-fr.gif">
</div>

<div align="center">
    <b><i>"Did you know you have rights? Constitution says you do, and so do I."</b></i><br>
    <i>~ James Morgan McGill</i>
</div>

## Rationale

The average person spends [141 minutes](https://www.statista.com/statistics/433871/daily-social-media-usage-worldwide/) a day online, yet [68% of people](https://www.law.ac.uk/about/press-releases/more-than-two-thirds-of-people-dont-read-their-contracts/) don't read the [Terms and Conditions *(T&Cs)*](https://www.iubenda.com/en/help/2859-terms-and-conditions-when-are-they-needed/) when they sign up for something. 

We all should.

`Goodman` is ***not*** intended to [shield you from legal liability](#legal-disclaimer) or to enable you to skip reading the T&Cs, but my hope is that it at least [draws some attention](#legal-disclaimer) to the things we're quietly agreeing to.

And yes, feel free to use `Goodman` on the [*Legal Disclaimer* section of this README.md](#legal-disclaimer).

![](./asset/reference/goodman.gif)

## Stack

* *Script*: [TypeScript](https://www.typescriptlang.org/), [Vite](https://vite.dev/), [pdfjs-dist](https://github.com/nicolo-ribaudo/pdfjs-dist), [diff](https://github.com/kpdecker/jsdiff)
* *Test*: [Vitest](https://vitest.dev/), [Playwright](https://playwright.dev/)
* *Lint*: [ESLint](https://eslint.org/), [Prettier](https://prettier.io/)

## Screenshots

### `Goodman` browser extension

<div align="center">
    <img src="./asset/reference/1.png" width="22%">
    <img src="./asset/reference/2.png" width="22%">
    <img src="./asset/reference/3.png" width="22%">
    <img src="./asset/reference/4.png" width="22%">
</div>

### `Goodman` on LinkedIn

<div align="center">
    <img src="./asset/reference/5.png" width="48%">
    <img src="./asset/reference/6.png" width="48%">
</div>

### `Goodman` on Substack

<div align="center">
    <img src="./asset/reference/7.png" width="90%">
</div>

## What `Goodman` can do 

* Automatic consent surface detection for checkboxes, banners/modals, and full-page legal text
* Extraction routing for inline text, linked legal pages, and PDFs
* Background analysis pipeline with cache, single-shot and chunked summarization
* Persisted `PageAnalysisRecord` state keyed by URL with tab-to-page index.
* Per-domain version history, summary diffs, text diffs, and notification gating
* Opt-in per-domain background checks that fingerprint a site's terms page and flag changes, with no provider calls
* Confirmation before long agreements that would need many provider requests

## Usage

> [!IMPORTANT]  
> Read the [legal disclaimer](#legal-disclaimer) before using `Goodman`.

Note that the below instructions are for manually building & loading `Goodman` into your browser [*(if its not currently supported)*](#supported-browsers).

1. First run this to install the repo and its dependancies locally.

```console
$ git clone https://github.com/gongahkia/goodman && cd goodman
$ nvm use
$ corepack enable && corepack use pnpm@10.32.1
$ pnpm install && pnpm build
```

2. Optionally run the below tests.

```console
$ pnpm typecheck
$ pnpm lint
$ pnpm test
$ pnpm build
$ pnpm exec playwright install chromium
$ pnpm test:e2e
```

To measure summary quality against a provider (this makes real, possibly billed API calls, so CI never runs it):

```console
$ GOODMAN_EVAL_PROVIDER=claude GOODMAN_EVAL_API_KEY=... pnpm eval
$ GOODMAN_EVAL_PROVIDER=ollama GOODMAN_EVAL_MODEL=llama3.2 pnpm eval
```

3. Then run the below based on your [current browser](#supported-browsers).

### Chrome

1. Copy and paste this link in the search bar *chrome://extensions/*.
2. Toggle *Developer mode* on.
3. Click *load unpacked*.
4. Open the `goodman` repo, click *select*.

### Firefox

1. Copy and paste this link in the search bar *about:debugging#/runtime/this-firefox*.
2. Click *load temporary add-on*.
3. Open the `goodman` repo, select `manifest.json`.

## Supported models

`Goodman` currently supports both [Cloud & Local](#supported-models) inference endpoints.

| Provider | Type | Default Model | Auth |
|---|---|---|---|
| [OpenAI](https://platform.openai.com/) | Cloud API | `gpt-6.2-sol` | API key |
| [Claude](https://docs.anthropic.com/en/api/) | Cloud API | `claude-sonnet-5-5` | API key |
| [Gemini](https://ai.google.dev/) | Cloud API | `gemini-3.8-flash` | API key |
| [Ollama](https://ollama.com/) | Local | User-configured | None (local) |
| [Custom](https://platform.openai.com/docs/api-reference/) | OpenAI-compatible | User-configured | API key + base URL |

## What `Goodman` does not do

* `Goodman` does not provide legal advice or replace reading the original T&Cs.
* `Goodman` does not auto-click, auto-accept, auto-decline, or block consent controls.
* `Goodman` does not run hosted inference or offer a hosted analysis backend.
* `Goodman` does not exfiltrate browsing history, account data, or page content to a Goodman-controlled service.

## Privacy and telemetry

`Goodman` has no telemetry, analytics, accounts, sync service, or Goodman-hosted inference. Page detection state, cache entries, version history, notification preferences, and provider settings are stored locally in browser extension storage.

When you configure OpenAI, Claude, Gemini, Ollama, or a custom OpenAI-compatible endpoint, `Goodman` sends only the extracted legal text and request metadata needed for summarization to that provider. Review your chosen provider's privacy policy and terms before enabling it.

## Supported browsers

Find `Goodman` on the [Firefox browser Add-ons](https://addons.mozilla.org/en-US/firefox/) store.

| Browser | Status | Link |
| :--- | :--- | :--- |
| Firefox | ![](https://img.shields.io/badge/Status-Up-brightgreen) | [addons.mozilla.org/en-US/firefox/addon/goodman/](https://addons.mozilla.org/en-US/firefox/addon/goodman) |
| Google Chrome | ![](https://img.shields.io/badge/Status-Not%20Publicly%20Listed-orange) | [status](./docs/chrome-web-store-status.md) |
| Safari | ![](https://img.shields.io/badge/Status-Unsupported-red) | NIL |

## Architecture

![](./asset/reference/architecture.png)

## Reference

The name `Goodman` is in reference to the American criminal defense lawyer [Saul Goodman](https://en.wikipedia.org/wiki/Saul_Goodman) *(the professional alias of [James Morgan "Jimmy" McGill](https://breakingbad.fandom.com/wiki/Jimmy_McGill))* who also acts as the titular protagonist of the acclaimed television series [*Breaking Bad*](https://breakingbad.fandom.com/wiki/Breaking_Bad_Wiki).

![](./asset/logo/saul_goodman.png)

## Legal Disclaimer

Goodman is provided "as is" without warranty of any kind, express or implied. Goodman is **not a substitute for professional legal advice**. AI-generated summaries of Terms & Conditions may be incomplete, inaccurate, or misleading. Always read the original legal text before agreeing to any terms.

Goodman keeps extracted legal text and analysis results locally in your browser's extension storage except for summaries you explicitly run through a configured provider. In that case, the extracted text is sent to your selected provider for summarization; review that provider's privacy policy and terms of use accordingly.

The developers of Goodman accept no liability for decisions made based on summaries or diffs produced by this extension. Use at your own risk.
