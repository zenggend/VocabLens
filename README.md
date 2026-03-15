# VocabLens

VocabLens is a Manifest V3 browser extension for learning vocabulary directly on live pages. It translates selected text, saves words and phrases into a local IndexedDB dictionary, scans text from images with OCR.space, and lets you manage everything from a modern popup deck.

## What it does

- Shows a floating overlay when you select text on a page
- Translates the selection with a cache-first pipeline:
  - local 24h translation cache
  - MyMemory first
  - LibreTranslate fallback
- Saves single words into `words` and multi-word selections into `phrases`
- Keeps full phrases intact as complete saved entries
- Reads English text from images through OCR.space after converting image bytes to PNG base64
- Lets you select words inside OCR results without losing the full OCR translation
- Speaks selected text with browser TTS
- Opens a dedicated full-page deck view in a browser tab for search, filtering, and review
- Keeps settings mirrored in both IndexedDB and `chrome.storage.local`

## Project structure

```text
src/
  background/
  content/
  shared/
  ui/popup/
  ui/options/
scripts/
test/
```

## Storage and privacy

Everything below is stored locally in the browser profile:

- saved words
- saved phrases
- translation cache
- settings, including the OCR API key

External requests only happen when the feature needs them:

- `api.mymemory.translated.net` for the primary translation request
- `libretranslate.com` and `translate.argosopentech.com` for translation fallback
- `api.ocr.space` for OCR image scanning

For OCR, the extension may temporarily request host access to the clicked image origin so the service worker can fetch the image bytes and normalize them before sending OCR data.

## Development checks

Requirements:

- Node.js 24+
- Google Chrome or Microsoft Edge

Available scripts:

- `npm.cmd test` runs unit tests with Node's built-in test runner
- `npm.cmd run validate` checks manifest references and JS syntax
- `npm.cmd run smoke` runs a deterministic local integration smoke covering manifest wiring, message contracts, text flow helpers, and language detection

## Loading the extension manually

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click `Load unpacked`
4. Choose the project root folder

## Notes

- OCR requires your own OCR.space API key in the options page.
- OCR image scanning is currently intended for English text in images.
- To translate an image, right-click it and choose `Scan image with VocabLens (OCR)`.
- Popup requests retry automatically to handle a sleeping MV3 service worker.
- Browser E2E checks are still best done manually by loading the unpacked extension in Chrome because extension automation through CDP can be environment-sensitive.
