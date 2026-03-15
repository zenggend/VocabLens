import { DEFAULT_SETTINGS, MAX_SELECTION_CHARS } from '../shared/config.js';
import { MESSAGE_TYPES } from '../shared/messaging/contracts.js';
import { sendRuntimeMessageWithRetry } from '../shared/messaging/runtime.js';
import { storageLocalGet } from '../shared/utils/chrome-api.js';
import { formatRelativeDate, isSelectionTooLong, tokeniseForDisplay } from '../shared/utils/text.js';

const ROOT_ID = 'vl-overlay-root';
const OCR_TEXT_ID = 'vl-ocr-text';
const PROVIDER_LABELS = Object.freeze({
  mymemory: 'MyMemory',
  libretranslate: 'LibreTranslate',
  argostranslate: 'LibreTranslate fallback',
  'same-language': 'Same language'
});

const state = {
  settings: { ...DEFAULT_SETTINGS },
  visible: false,
  mode: 'selection',
  sourceText: '',
  sourceLangResolved: '',
  translation: '',
  translationNotice: '',
  translationError: '',
  loading: false,
  saveBusy: false,
  saveWordBusy: false,
  statusMessage: '',
  statusTone: 'success',
  anchorRect: null,
  position: { left: 24, top: 24 },
  dragged: false,
  ocrText: '',
  ocrSelection: '',
  ocrSelectionTranslation: '',
  ocrSelectionError: '',
  scanning: false,
  showSettingsCta: false,
  lastUpdatedAt: 0
};

let overlay;
let overlayElements;
let translateRequestId = 0;
let ocrSelectionRequestId = 0;
let statusTimer = null;
let dragState = null;

function createOverlay() {
  if (overlay) {
    return;
  }

  overlay = document.createElement('aside');
  overlay.id = ROOT_ID;
  overlay.innerHTML = `
    <div class="vl-shell">
      <header class="vl-header" data-vl-drag-handle="true">
        <div>
          <div class="vl-eyebrow">VocabLens</div>
          <div class="vl-title-row">
            <strong class="vl-title">Reading helper</strong>
            <span class="vl-badge" data-vl-badge hidden>OCR</span>
          </div>
        </div>
        <button class="vl-icon-button" data-vl-action="close" aria-label="Close">x</button>
      </header>
      <div class="vl-body">
        <section class="vl-section">
          <div class="vl-section-label" data-vl-source-label>Selected text</div>
          <div class="vl-source-card">
            <div class="vl-source-text" data-vl-source></div>
          </div>
        </section>
        <section class="vl-section">
          <div class="vl-section-head">
            <span class="vl-section-label">Translation result</span>
            <span class="vl-inline-note" data-vl-lang-note></span>
          </div>
          <div class="vl-translation-card" data-vl-translation-card>
            <div class="vl-spinner" data-vl-loading hidden></div>
            <div class="vl-translation-text" data-vl-translation></div>
            <div class="vl-inline-note" data-vl-translation-note></div>
            <div class="vl-error" data-vl-error hidden></div>
          </div>
        </section>
        <section class="vl-section vl-hidden" data-vl-ocr-panel>
          <div class="vl-section-head">
            <span class="vl-section-label">OCR text</span>
            <span class="vl-inline-note">Select any fragment below without losing the full translation</span>
          </div>
          <div class="vl-ocr-card" id="${OCR_TEXT_ID}" data-vl-ocr-text></div>
          <div class="vl-selection-card vl-hidden" data-vl-ocr-selection-panel>
            <div class="vl-section-label">Selected inside OCR</div>
            <div class="vl-selection-original" data-vl-ocr-selection></div>
            <div class="vl-selection-translation" data-vl-ocr-selection-translation></div>
            <div class="vl-inline-note" data-vl-ocr-selection-note></div>
          </div>
        </section>
      </div>
      <footer class="vl-footer">
        <div class="vl-actions">
          <button class="vl-button vl-button-primary" data-vl-action="translate">Translate now</button>
          <button class="vl-button" data-vl-action="save">Save</button>
          <button class="vl-button vl-hidden" data-vl-action="save-word">Save word</button>
          <button class="vl-button" data-vl-action="copy">Copy</button>
          <button class="vl-button" data-vl-action="speak">Speak</button>
          <button class="vl-button vl-hidden" data-vl-action="settings">Settings</button>
        </div>
        <div class="vl-status" data-vl-status></div>
      </footer>
    </div>
  `;

  document.documentElement.appendChild(overlay);

  overlayElements = {
    badge: overlay.querySelector('[data-vl-badge]'),
    sourceLabel: overlay.querySelector('[data-vl-source-label]'),
    source: overlay.querySelector('[data-vl-source]'),
    langNote: overlay.querySelector('[data-vl-lang-note]'),
    loading: overlay.querySelector('[data-vl-loading]'),
    translation: overlay.querySelector('[data-vl-translation]'),
    translationNote: overlay.querySelector('[data-vl-translation-note]'),
    translationError: overlay.querySelector('[data-vl-error]'),
    ocrPanel: overlay.querySelector('[data-vl-ocr-panel]'),
    ocrText: overlay.querySelector('[data-vl-ocr-text]'),
    ocrSelectionPanel: overlay.querySelector('[data-vl-ocr-selection-panel]'),
    ocrSelection: overlay.querySelector('[data-vl-ocr-selection]'),
    ocrSelectionTranslation: overlay.querySelector('[data-vl-ocr-selection-translation]'),
    ocrSelectionNote: overlay.querySelector('[data-vl-ocr-selection-note]'),
    status: overlay.querySelector('[data-vl-status]'),
    translateButton: overlay.querySelector('[data-vl-action="translate"]'),
    saveButton: overlay.querySelector('[data-vl-action="save"]'),
    saveWordButton: overlay.querySelector('[data-vl-action="save-word"]'),
    settingsButton: overlay.querySelector('[data-vl-action="settings"]'),
    footer: overlay.querySelector('.vl-footer')
  };

  overlay.addEventListener('click', handleOverlayClick);
  overlay.querySelector('.vl-header').addEventListener('pointerdown', startDrag);
  overlayElements.ocrText.addEventListener('mouseup', onOcrTextMouseUp);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', () => {
    if (state.visible && !state.dragged) {
      repositionOverlay();
    }
  });
}

function onKeyDown(event) {
  if (event.key === 'Escape' && state.visible) {
    hideOverlay();
  }
}

function handleOverlayClick(event) {
  const action = event.target.closest('[data-vl-action]')?.dataset.vlAction;
  if (!action) {
    return;
  }

  event.preventDefault();

  if (action === 'close') {
    hideOverlay();
    return;
  }

  if (action === 'translate') {
    void translateActiveText(true);
    return;
  }

  if (action === 'save') {
    void saveCurrentSelection();
    return;
  }

  if (action === 'save-word') {
    void saveCurrentOcrSelection();
    return;
  }

  if (action === 'copy') {
    void copyCurrentText();
    return;
  }

  if (action === 'speak') {
    void speakCurrentText();
    return;
  }

  if (action === 'settings') {
    chrome.runtime.openOptionsPage();
  }
}

function startDrag(event) {
  if (event.button !== 0) {
    return;
  }

  if (event.target.closest('[data-vl-action]')) {
    return;
  }

  dragState = {
    pointerId: event.pointerId,
    startLeft: state.position.left,
    startTop: state.position.top,
    clientX: event.clientX,
    clientY: event.clientY
  };

  state.dragged = true;
  overlay.setPointerCapture?.(event.pointerId);
  overlay.addEventListener('pointermove', onDragMove);
  overlay.addEventListener('pointerup', stopDrag);
  overlay.addEventListener('pointercancel', stopDrag);
}

function onDragMove(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }

  const deltaX = event.clientX - dragState.clientX;
  const deltaY = event.clientY - dragState.clientY;
  state.position.left = dragState.startLeft + deltaX;
  state.position.top = dragState.startTop + deltaY;
  clampPosition();
  applyPosition();
}

function stopDrag(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }

  overlay.releasePointerCapture?.(event.pointerId);
  overlay.removeEventListener('pointermove', onDragMove);
  overlay.removeEventListener('pointerup', stopDrag);
  overlay.removeEventListener('pointercancel', stopDrag);
  dragState = null;
}

function applyPosition() {
  overlay.style.left = `${state.position.left}px`;
  overlay.style.top = `${state.position.top}px`;
}

function clampPosition() {
  const rect = overlay.getBoundingClientRect();
  const padding = 16;
  state.position.left = Math.min(
    Math.max(padding, state.position.left),
    Math.max(padding, window.innerWidth - rect.width - padding)
  );
  state.position.top = Math.min(
    Math.max(padding, state.position.top),
    Math.max(padding, window.innerHeight - rect.height - padding)
  );
}

function repositionOverlay() {
  if (!state.anchorRect) {
    clampPosition();
    applyPosition();
    return;
  }

  const rect = overlay.getBoundingClientRect();
  const padding = 16;
  let left = state.anchorRect.left;
  let top = state.anchorRect.bottom + 12;

  if (left + rect.width > window.innerWidth - padding) {
    left = window.innerWidth - rect.width - padding;
  }

  if (top + rect.height > window.innerHeight - padding) {
    top = state.anchorRect.top - rect.height - 12;
  }

  state.position.left = Math.max(padding, left);
  state.position.top = Math.max(padding, top);
  clampPosition();
  applyPosition();
}

function setStatus(message, tone = 'success', timeoutMs = 1700) {
  state.statusMessage = message;
  state.statusTone = tone;
  render();

  if (statusTimer) {
    clearTimeout(statusTimer);
  }

  if (timeoutMs > 0) {
    statusTimer = setTimeout(() => {
      state.statusMessage = '';
      render();
    }, timeoutMs);
  }
}

function resetTransientState() {
  state.translation = '';
  state.translationNotice = '';
  state.translationError = '';
  state.loading = false;
  state.saveBusy = false;
  state.saveWordBusy = false;
  state.statusMessage = '';
  state.scanning = false;
  state.showSettingsCta = false;
  state.ocrSelection = '';
  state.ocrSelectionTranslation = '';
  state.ocrSelectionError = '';
  state.lastUpdatedAt = 0;
}

function showOverlayWithState(nextState) {
  createOverlay();
  Object.assign(state, nextState);
  state.visible = true;
  overlay.hidden = false;
  render();
}

function hideOverlay() {
  if (!overlay) {
    return;
  }

  state.visible = false;
  overlay.hidden = true;
}

function renderHighlightedTranslation(container, text, highlight) {
  container.textContent = '';

  if (!text) {
    return;
  }

  if (!highlight) {
    container.textContent = text;
    return;
  }

  const lowerText = text.toLowerCase();
  const lowerHighlight = highlight.toLowerCase();
  const start = lowerText.indexOf(lowerHighlight);

  if (start === -1) {
    container.textContent = text;
    return;
  }

  container.append(document.createTextNode(text.slice(0, start)));
  const mark = document.createElement('mark');
  mark.textContent = text.slice(start, start + highlight.length);
  container.append(mark, document.createTextNode(text.slice(start + highlight.length)));
}

function renderOcrTokens(text) {
  overlayElements.ocrText.textContent = '';
  const fragment = document.createDocumentFragment();

  for (const line of String(text || '').split(/\r?\n/)) {
    const row = document.createElement('div');
    row.className = 'vl-ocr-line';
    for (const token of tokeniseForDisplay(line)) {
      const span = document.createElement('span');
      span.className = token.kind === 'word' ? 'vl-ocr-token' : 'vl-ocr-space';
      span.textContent = token.value;
      row.appendChild(span);
    }
    fragment.appendChild(row);
  }

  overlayElements.ocrText.appendChild(fragment);
}

function formatProviderLabel(provider) {
  return PROVIDER_LABELS[provider] || 'translation provider';
}

function buildTranslationNotice(data, wasTruncated) {
  let baseNotice = '';

  if (data.fromCache) {
    baseNotice = 'Used a saved translation from the last 24 hours.';
  } else if (data.provider === 'same-language') {
    baseNotice = 'Source and target language match, so the original text was kept.';
  } else {
    baseNotice = `Fetched a fresh translation from ${formatProviderLabel(data.provider)}.`;
  }

  if (wasTruncated) {
    return `${baseNotice} Translated first ${MAX_SELECTION_CHARS} chars.`;
  }

  return baseNotice;
}

function getTranslateButtonLabel() {
  if (state.loading || state.scanning) {
    return 'Working...';
  }

  if (state.translation) {
    return 'Refresh';
  }

  return 'Translate now';
}

function render() {
  if (!overlay || !state.visible) {
    return;
  }

  overlay.dataset.mode = state.mode;
  overlayElements.badge.hidden = state.mode !== 'ocr';
  overlayElements.sourceLabel.textContent = state.mode === 'ocr' ? 'Image status' : 'Selected text';
  overlayElements.source.textContent = state.sourceText;
  overlayElements.langNote.textContent = state.sourceLangResolved
    ? `${state.sourceLangResolved.toUpperCase()} -> ${state.settings.targetLang.toUpperCase()}`
    : '';
  overlayElements.loading.hidden = !state.loading && !state.scanning;
  overlayElements.translationError.hidden = !state.translationError;
  overlayElements.translationError.textContent = state.translationError;
  overlayElements.translationNote.textContent = state.translationNotice;
  renderHighlightedTranslation(
    overlayElements.translation,
    state.translation,
    state.ocrSelectionTranslation
  );

  overlayElements.ocrPanel.classList.toggle('vl-hidden', state.mode !== 'ocr');
  if (state.mode === 'ocr') {
    renderOcrTokens(state.ocrText);
  }

  overlayElements.ocrSelectionPanel.classList.toggle('vl-hidden', !state.ocrSelection);
  overlayElements.ocrSelection.textContent = state.ocrSelection;
  overlayElements.ocrSelectionTranslation.textContent = state.ocrSelectionTranslation;
  overlayElements.ocrSelectionNote.textContent = state.ocrSelectionError || '';

  overlayElements.translateButton.textContent = getTranslateButtonLabel();
  overlayElements.translateButton.disabled = state.loading
    || state.scanning
    || !(state.mode === 'ocr' ? (state.ocrText || state.sourceText) : state.sourceText);
  overlayElements.saveButton.classList.toggle('vl-hidden', state.mode === 'ocr');
  overlayElements.saveButton.disabled = state.saveBusy || !state.sourceText;
  overlayElements.saveWordButton.classList.toggle('vl-hidden', !(state.mode === 'ocr' && state.ocrSelection));
  overlayElements.saveWordButton.disabled = state.saveWordBusy || !state.ocrSelection;
  overlayElements.settingsButton.classList.toggle('vl-hidden', !state.showSettingsCta);
  overlayElements.status.textContent = state.statusMessage;
  overlayElements.status.dataset.tone = state.statusTone;
  overlayElements.footer.dataset.updatedAt = state.lastUpdatedAt ? formatRelativeDate(state.lastUpdatedAt) : '';

  requestAnimationFrame(() => {
    if (!state.dragged) {
      repositionOverlay();
    } else {
      clampPosition();
      applyPosition();
    }
  });
}

async function loadSettings() {
  state.settings = await storageLocalGet({ ...DEFAULT_SETTINGS });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') {
    return;
  }

  for (const [key, change] of Object.entries(changes)) {
    state.settings[key] = change.newValue;
  }
});

function getSelectionRect(selection) {
  if (!selection || selection.rangeCount === 0) {
    return null;
  }

  return selection.getRangeAt(0).getBoundingClientRect();
}

function getCurrentPageSelection() {
  const selection = window.getSelection();
  const text = selection?.toString().trim() || '';
  if (!text || selection?.isCollapsed) {
    return null;
  }

  return {
    selection,
    text,
    rect: getSelectionRect(selection)
  };
}

function isEventInsideOverlay(target) {
  return overlay?.contains(target) ?? false;
}

async function openSelectionOverlay(input) {
  const selection = input.selection || getCurrentPageSelection();
  if (!selection?.text) {
    return;
  }

  state.dragged = false;
  resetTransientState();
  showOverlayWithState({
    mode: 'selection',
    sourceText: selection.text,
    sourceLangResolved: '',
    translation: '',
    translationNotice: '',
    translationError: '',
    ocrText: '',
    anchorRect: selection.rect || {
      left: Math.min(window.innerWidth - 360, 24),
      right: Math.min(window.innerWidth - 24, 384),
      top: 32,
      bottom: 32,
      width: 0,
      height: 0
    }
  });

  if (isSelectionTooLong(selection.text, MAX_SELECTION_CHARS)) {
    state.translationError = 'Selection too long. Select fewer words.';
    render();
    return;
  }

  if (input.forceTranslate || state.settings.autoTranslate) {
    await translateActiveText(Boolean(input.forceTranslate));
    return;
  }

  state.translationNotice = 'Auto-translate is off. Press Translate now when you want a result.';
  render();
}

async function translateActiveText(force) {
  const text = state.mode === 'ocr'
    ? state.ocrText.slice(0, MAX_SELECTION_CHARS)
    : state.sourceText;
  if (!text) {
    return;
  }

  translateRequestId += 1;
  const requestId = translateRequestId;
  state.loading = true;
  state.translationError = '';
  if (force && !state.translation) {
    state.translationNotice = 'Translating...';
  }
  render();

  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.TRANSLATE,
      payload: {
        text,
        sourceLang: state.settings.sourceLang,
        targetLang: state.settings.targetLang
      }
    });

    if (requestId !== translateRequestId) {
      return;
    }

    state.loading = false;
    state.translation = data.translation;
    state.translationNotice = buildTranslationNotice(
      data,
      state.mode === 'ocr' && state.ocrText.length > MAX_SELECTION_CHARS
    );
    state.translationError = '';
    state.sourceLangResolved = data.sourceLangResolved || '';
    state.lastUpdatedAt = Date.now();
    render();
  } catch (error) {
    if (requestId !== translateRequestId) {
      return;
    }

    state.loading = false;
    state.translationNotice = '';
    state.translationError = error?.message || 'Translation unavailable.';
    render();
  }
}

async function saveCurrentSelection() {
  if (!state.sourceText || state.saveBusy) {
    return;
  }

  state.saveBusy = true;
  render();

  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.SAVE_VOCAB,
      payload: {
        text: state.sourceText,
        translation: state.translation
      }
    });
    state.saveBusy = false;
    setStatus('Saved');
  } catch (error) {
    state.saveBusy = false;
    setStatus(error?.message || 'Save failed.', 'error', 2400);
  }
}

async function saveCurrentOcrSelection() {
  if (!state.ocrSelection || state.saveWordBusy) {
    return;
  }

  state.saveWordBusy = true;
  render();

  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.SAVE_VOCAB,
      payload: {
        text: state.ocrSelection,
        translation: state.ocrSelectionTranslation
      }
    });
    state.saveWordBusy = false;
    setStatus('Saved word');
  } catch (error) {
    state.saveWordBusy = false;
    setStatus(error?.message || 'Save failed.', 'error', 2400);
  }
}

function getPreferredCopyText() {
  if (state.mode === 'ocr' && state.ocrSelectionTranslation) {
    return state.ocrSelectionTranslation;
  }

  if (state.translation) {
    return state.translation;
  }

  if (state.mode === 'ocr') {
    return state.ocrSelection || state.ocrText;
  }

  return state.sourceText;
}

async function copyCurrentText() {
  const text = getPreferredCopyText();
  if (!text) {
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    setStatus('Copied');
  } catch {
    setStatus('Copy failed.', 'error', 2200);
  }
}

async function speakCurrentText() {
  const text = state.mode === 'ocr'
    ? (state.ocrSelection || state.ocrText.slice(0, 260))
    : state.sourceText;

  if (!text) {
    return;
  }

  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.SPEAK_TEXT,
      payload: {
        text,
        sourceLang: state.sourceLangResolved || state.settings.sourceLang
      }
    });
    setStatus('Speaking...', 'info', 1000);
  } catch (error) {
    setStatus(error?.message || 'Speak failed.', 'error', 2200);
  }
}

function findImageByUrl(imageUrl) {
  return [...document.images].find((image) => image.currentSrc === imageUrl || image.src === imageUrl) || null;
}

async function captureImageAsPngDataUrl(imageUrl) {
  const image = findImageByUrl(imageUrl);
  if (!image || !image.naturalWidth || !image.naturalHeight) {
    return '';
  }

  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');

  if (!context) {
    return '';
  }

  try {
    context.drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

async function startOcrOverlay(payload) {
  state.dragged = false;
  resetTransientState();
  showOverlayWithState({
    mode: 'ocr',
    sourceText: 'Preparing OCR for the selected image...',
    translation: '',
    translationNotice: '',
    translationError: '',
    ocrText: '',
    anchorRect: {
      left: window.innerWidth - 380,
      right: window.innerWidth - 24,
      top: 32,
      bottom: 32,
      width: 0,
      height: 0
    },
    scanning: true
  });

  state.translationNotice = 'Scanning image and extracting text...';
  render();

  const base64Image = await captureImageAsPngDataUrl(payload.imageUrl);

  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.OCR_IMAGE_URL,
      payload: {
        imageUrl: payload.imageUrl,
        base64Image,
        canUseRemoteFetch: payload.canUseRemoteFetch
      }
    });

    state.scanning = false;
    state.sourceText = 'Image text extracted below.';
    state.ocrText = data.text;
    state.translation = data.translation;
    state.translationNotice = data.translation
      ? buildTranslationNotice(data.translationMeta || {}, Boolean(data.translationTruncated))
      : '';
    state.translationError = data.translationError?.message || '';
    state.sourceLangResolved = data.translationMeta?.sourceLangResolved || '';
    state.showSettingsCta = false;
    state.lastUpdatedAt = Date.now();
    render();
  } catch (error) {
    state.scanning = false;
    state.translation = '';
    state.translationNotice = '';
    state.translationError = error?.message || 'OCR processing error.';
    state.showSettingsCta = /OCR API key is not set/i.test(state.translationError);
    render();
  }
}

async function onOcrTextMouseUp() {
  const selection = window.getSelection();
  const text = selection?.toString().trim() || '';
  if (!text || !overlayElements.ocrText.contains(selection?.anchorNode)) {
    return;
  }

  ocrSelectionRequestId += 1;
  const requestId = ocrSelectionRequestId;
  state.ocrSelection = text;
  state.ocrSelectionTranslation = '';
  state.ocrSelectionError = 'Translating selection...';
  render();

  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.TRANSLATE,
      payload: {
        text,
        sourceLang: state.settings.sourceLang,
        targetLang: state.settings.targetLang
      }
    });

    if (requestId !== ocrSelectionRequestId) {
      return;
    }

    state.ocrSelectionTranslation = data.translation;
    state.ocrSelectionError = data.translation
      ? 'Full translation stays visible above.'
      : 'Translation unavailable for this fragment.';
    render();
  } catch (error) {
    if (requestId !== ocrSelectionRequestId) {
      return;
    }

    state.ocrSelectionTranslation = '';
    state.ocrSelectionError = error?.message || 'Translation unavailable.';
    render();
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void sender;

  if (message.type === MESSAGE_TYPES.OPEN_SELECTION_OVERLAY) {
    void openSelectionOverlay({ forceTranslate: true });
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === MESSAGE_TYPES.START_OCR_OVERLAY) {
    void startOcrOverlay(message.payload || {});
    sendResponse({ ok: true });
    return false;
  }

  return false;
});

document.addEventListener('mouseup', (event) => {
  if (isEventInsideOverlay(event.target)) {
    return;
  }

  setTimeout(() => {
    if (!state.settings.showOverlay) {
      return;
    }

    const selection = getCurrentPageSelection();
    if (!selection?.text) {
      return;
    }

    void openSelectionOverlay({ selection });
  }, 0);
});

void loadSettings().catch((error) => {
  document.documentElement.dataset.vocabLensContentLoaded = 'error';
  document.documentElement.dataset.vocabLensContentError = String(error?.message || error);
});
document.documentElement.dataset.vocabLensContentLoaded = 'true';
