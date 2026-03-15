/*
 * content.js
 *
 * Injected into every page, this script listens for text selections and displays
 * a floating overlay with the translation. It communicates with the
 * service worker to perform translations, save words/phrases, speak text and
 * initiate OCR processing for images. Settings are read from
 * chrome.storage.local for quick access.
 */

import { MESSAGE } from '../shared/messaging.js';

// Cached settings; initialised on first use
let settings = null;

async function loadSettings() {
  if (settings) return settings;
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (items) => {
      settings = items || {};
      resolve(settings);
    });
  });
}

// Overlay DOM element and state
let overlayEl = null;
let overlayVisible = false;
let currentOriginalText = '';
let currentTranslation = '';
let ocrMode = false;

/**
 * Creates the overlay element and appends it to the document body. Only
 * called once.
 */
function createOverlay() {
  if (overlayEl) return;
  overlayEl = document.createElement('div');
  overlayEl.id = 'vocab-lens-overlay';
  overlayEl.style.position = 'fixed';
  overlayEl.style.zIndex = '2147483647';
  overlayEl.style.maxWidth = '300px';
  overlayEl.style.minWidth = '200px';
  overlayEl.style.background = '#f9f9f9';
  overlayEl.style.border = '1px solid #ccc';
  overlayEl.style.borderRadius = '8px';
  overlayEl.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
  overlayEl.style.fontSize = '14px';
  overlayEl.style.color = '#222';
  overlayEl.style.padding = '8px';
  overlayEl.style.display = 'none';
  overlayEl.style.backdropFilter = 'blur(6px)';
  overlayEl.innerHTML = `
    <div class="vl-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <span class="vl-label" style="font-weight:bold;">Translation</span>
      <button class="vl-close" style="background:none; border:none; font-size:16px; cursor:pointer;">×</button>
    </div>
    <div class="vl-body">
      <div class="vl-source" style="font-style:italic; margin-bottom:4px;"></div>
      <div class="vl-translation" style="margin-bottom:4px;"></div>
      <div class="vl-ocr" style="display:none; max-height:150px; overflow-y:auto; border-top:1px solid #eee; padding-top:4px; margin-top:4px;"></div>
      <div class="vl-selected-translation" style="display:none; margin-top:4px; color:#555;"></div>
    </div>
    <div class="vl-actions" style="display:flex; gap:4px; margin-top:4px;">
      <button class="vl-save" style="flex:1; padding:4px; cursor:pointer;">Save</button>
      <button class="vl-copy" style="flex:1; padding:4px; cursor:pointer;">Copy</button>
      <button class="vl-speak" style="flex:1; padding:4px; cursor:pointer;">Speak</button>
    </div>
    <div class="vl-status" style="margin-top:4px; font-size:12px; color:green;"></div>
  `;
  document.body.appendChild(overlayEl);
  // Event listeners for overlay buttons
  overlayEl.querySelector('.vl-close').addEventListener('click', hideOverlay);
  overlayEl.querySelector('.vl-copy').addEventListener('click', onCopyClicked);
  overlayEl.querySelector('.vl-save').addEventListener('click', onSaveClicked);
  overlayEl.querySelector('.vl-speak').addEventListener('click', onSpeakClicked);
  // Click outside overlay to close
  document.addEventListener('keydown', (e) => {
    if (overlayVisible && e.key === 'Escape') {
      hideOverlay();
    }
  });
  // Handle selection inside OCR text
  overlayEl.querySelector('.vl-ocr').addEventListener('mouseup', onOcrSelection);
}

/**
 * Hides the overlay and resets state.
 */
function hideOverlay() {
  if (overlayEl) {
    overlayEl.style.display = 'none';
  }
  overlayVisible = false;
  currentOriginalText = '';
  currentTranslation = '';
  ocrMode = false;
}

/**
 * Displays the overlay near the given coordinates and fills in the original
 * text. Optionally resets translation content.
 * @param {number} x
 * @param {number} y
 * @param {string} original
 */
function showOverlayAt(x, y, original) {
  createOverlay();
  overlayVisible = true;
  currentOriginalText = original;
  overlayEl.querySelector('.vl-source').textContent = original;
  overlayEl.querySelector('.vl-translation').textContent = '';
  overlayEl.querySelector('.vl-ocr').style.display = 'none';
  overlayEl.querySelector('.vl-selected-translation').style.display = 'none';
  overlayEl.querySelector('.vl-status').textContent = '';
  overlayEl.querySelector('.vl-save').disabled = false;
  overlayEl.style.display = 'block';
  // Measure overlay size after being displayed
  const rect = overlayEl.getBoundingClientRect();
  let posX = x;
  let posY = y + 10; // Slight offset below selection
  const padding = 8;
  if (posX + rect.width + padding > window.innerWidth) {
    posX = window.innerWidth - rect.width - padding;
  }
  if (posY + rect.height + padding > window.innerHeight) {
    posY = y - rect.height - 10;
    if (posY < 0) posY = padding;
  }
  overlayEl.style.left = `${Math.max(padding, posX)}px`;
  overlayEl.style.top = `${Math.max(padding, posY)}px`;
}

/**
 * Updates the translation section of the overlay.
 * @param {string} translation
 */
function setTranslation(translation) {
  currentTranslation = translation;
  const el = overlayEl.querySelector('.vl-translation');
  el.textContent = translation;
}

/**
 * Shows a message in the status line for a short duration.
 * @param {string} text
 * @param {number} [timeout]
 */
function showStatus(text, timeout = 1500) {
  const statusEl = overlayEl.querySelector('.vl-status');
  statusEl.style.color = text.toLowerCase().includes('error') ? 'red' : 'green';
  statusEl.textContent = text;
  if (timeout > 0) {
    setTimeout(() => {
      statusEl.textContent = '';
    }, timeout);
  }
}

/**
 * Handles the copy action. Copies the translation if available, otherwise
 * copies the original text.
 */
function onCopyClicked() {
  const textToCopy = currentTranslation || currentOriginalText;
  navigator.clipboard.writeText(textToCopy).then(() => {
    showStatus('Copied');
  }).catch(() => {
    showStatus('Copy failed', 2000);
  });
}

/**
 * Handles the save action. Determines whether the selection is a phrase or
 * single word and notifies the service worker to store it.
 */
function onSaveClicked() {
  const text = currentOriginalText;
  if (!text) return;
  // Determine if it is a phrase: contains whitespace
  const isPhrase = /\s/.test(text.trim());
  // Prevent double saving
  overlayEl.querySelector('.vl-save').disabled = true;
  chrome.runtime.sendMessage({
    type: MESSAGE.SAVE_VOCAB,
    text: text.trim(),
    translation: currentTranslation || '',
    isPhrase
  }, (res) => {
    if (chrome.runtime.lastError) {
      showStatus('Save failed', 2000);
    } else {
      showStatus('✓ Saved');
    }
  });
}

/**
 * Handles the speak action by delegating to the service worker.
 */
function onSpeakClicked() {
  const text = currentOriginalText;
  if (!text) return;
  loadSettings().then((s) => {
    chrome.runtime.sendMessage({ type: MESSAGE.SPEAK, text, lang: s.sourceLang || 'auto' });
  });
}

/**
 * Processes text selection events to show overlay and optionally translate.
 */
async function handleSelectionEvent(e) {
  const s = await loadSettings();
  if (!s.showOverlay) return;
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return;
  const text = selection.toString().trim();
  if (!text) return;
  // Limit selection length
  const maxLen = 1000;
  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  showOverlayAt(rect.left + window.scrollX, rect.bottom + window.scrollY, text);
  // If selection too long, show hint instead of translating
  if (text.length > maxLen) {
    setTranslation('Selection too long. Select fewer words.');
    return;
  }
  // Auto translate if enabled
  if (s.autoTranslate) {
    chrome.runtime.sendMessage({
      type: MESSAGE.TRANSLATE,
      text: text,
      sourceLang: s.sourceLang || 'auto',
      targetLang: s.targetLang || 'en'
    }, (res) => {
      if (chrome.runtime.lastError) {
        setTranslation('Error: ' + chrome.runtime.lastError.message);
        return;
      }
      if (res && res.translation) {
        setTranslation(res.translation);
      } else {
        setTranslation(res?.error || 'Translation unavailable');
      }
    });
  } else {
    setTranslation('');
  }
}

/**
 * Handles OCR selection inside overlay. When the user selects a word in the OCR
 * text, translate it separately and highlight within the full translation.
 */
function onOcrSelection() {
  const selection = window.getSelection();
  const word = selection.toString().trim();
  if (!word) return;
  loadSettings().then((s) => {
    chrome.runtime.sendMessage({
      type: MESSAGE.TRANSLATE,
      text: word,
      sourceLang: s.sourceLang || 'auto',
      targetLang: s.targetLang || 'en'
    }, (res) => {
      const el = overlayEl.querySelector('.vl-selected-translation');
      if (res && res.translation) {
        el.textContent = `${word} → ${res.translation}`;
      } else {
        el.textContent = `${word} → ${res?.error || '…'}`;
      }
      el.style.display = 'block';
    });
  });
}

/**
 * Displays OCR result in the overlay. This includes the full OCR text and
 * the translation of the first part.
 * @param {string} ocrText
 * @param {string} translation
 * @param {boolean} truncated Whether the translation is truncated
 */
function showOcrResult(ocrText, translation, truncated) {
  ocrMode = true;
  const ocrContainer = overlayEl.querySelector('.vl-ocr');
  ocrContainer.innerHTML = '';
  // Split text into lines and words and wrap each in spans for selection
  const lines = ocrText.split(/\n+/);
  lines.forEach((line) => {
    const lineEl = document.createElement('div');
    line.split(/(\s+)/).forEach((token) => {
      const span = document.createElement('span');
      span.textContent = token;
      // Only add cursor style for word tokens
      if (!/\s+/.test(token)) {
        span.style.cursor = 'pointer';
      }
      lineEl.appendChild(span);
    });
    ocrContainer.appendChild(lineEl);
  });
  ocrContainer.style.display = 'block';
  // Display translation of snippet
  setTranslation(translation + (truncated ? ' (translated first 1000 chars)' : ''));
}

/**
 * Message listener for commands sent from the service worker. Handles
 * context menu actions and OCR results.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case MESSAGE.TRANSLATE: {
        // Triggered via context menu to translate selection
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed) {
          return;
        }
        const text = selection.toString().trim();
        if (!text) return;
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        showOverlayAt(rect.left + window.scrollX, rect.bottom + window.scrollY, text);
        // Use stored settings
        const s = await loadSettings();
        const maxLen = 1000;
        if (text.length > maxLen) {
          setTranslation('Selection too long. Select fewer words.');
          return;
        }
        chrome.runtime.sendMessage({
          type: MESSAGE.TRANSLATE,
          text,
          sourceLang: s.sourceLang || 'auto',
          targetLang: s.targetLang || 'en'
        }, (res) => {
          if (res && res.translation) {
            setTranslation(res.translation);
          } else {
            setTranslation(res?.error || 'Translation unavailable');
          }
        });
        break;
      }
      case MESSAGE.START_OCR: {
        // The user triggered OCR from context menu; show overlay and start scanning
        const { url } = message;
        const posX = 50;
        const posY = 50;
        showOverlayAt(posX, posY, '');
        setTranslation('');
        overlayEl.querySelector('.vl-ocr').style.display = 'none';
        overlayEl.querySelector('.vl-selected-translation').style.display = 'none';
        overlayEl.querySelector('.vl-source').textContent = 'Image OCR';
        overlayEl.querySelector('.vl-status').textContent = 'Scanning…';
        overlayEl.querySelector('.vl-save').disabled = true;
        // Request OCR from background
        chrome.runtime.sendMessage({ type: MESSAGE.OCR_IMAGE_URL, url }, (res) => {
          overlayEl.querySelector('.vl-status').textContent = '';
          if (res.error) {
            setTranslation('Error: ' + res.error);
            return;
          }
          currentOriginalText = ''; // OCR mode does not support saving full text directly
          showOcrResult(res.text, res.translation || '', res.truncated);
        });
        break;
      }
      case MESSAGE.OCR_RESULT: {
        // Not used in current architecture (handled via callback above)
        break;
      }
      default:
        break;
    }
  })();
});

// Listen for mouseup events to detect selections
document.addEventListener('mouseup', (e) => {
  // Delay slightly to allow selection to update
  setTimeout(() => {
    handleSelectionEvent(e);
  }, 10);
});

// Hide overlay on scroll (optional)
window.addEventListener('scroll', () => {
  if (overlayVisible) {
    hideOverlay();
  }
});