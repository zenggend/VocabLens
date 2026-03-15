import { DEFAULT_SETTINGS } from '../../shared/config.js';
import { TRANSLATION_LANGUAGES } from '../../shared/constants/languages.js';
import { MESSAGE_TYPES } from '../../shared/messaging/contracts.js';
import { sendRuntimeMessageWithRetry } from '../../shared/messaging/runtime.js';
import { enhanceCustomSelects, syncCustomSelect } from '../../shared/ui/custom-select.js';

const elements = {
  saveState: document.getElementById('save-state'),
  saveButton: document.getElementById('save-settings'),
  resetButton: document.getElementById('reset-settings'),
  showOverlay: document.getElementById('showOverlay'),
  autoTranslate: document.getElementById('autoTranslate'),
  sourceLang: document.getElementById('sourceLang'),
  targetLang: document.getElementById('targetLang'),
  ocrApiKey: document.getElementById('ocrApiKey')
};

let savedSettings = { ...DEFAULT_SETTINGS };
let draftSettings = { ...DEFAULT_SETTINGS };

function setSaveState(message, tone = 'ready') {
  elements.saveState.textContent = message;
  elements.saveState.dataset.tone = tone;
}

function fillLanguageSelect(select, languages) {
  const fragment = document.createDocumentFragment();
  for (const language of languages) {
    const option = document.createElement('option');
    option.value = language.code;
    option.textContent = `${language.label} (${language.code})`;
    fragment.appendChild(option);
  }
  select.appendChild(fragment);
}

function populateLanguageOptions() {
  fillLanguageSelect(elements.sourceLang, TRANSLATION_LANGUAGES);
  fillLanguageSelect(
    elements.targetLang,
    TRANSLATION_LANGUAGES.filter((language) => language.code !== 'auto')
  );
}

function applySettings(settings) {
  const next = { ...DEFAULT_SETTINGS, ...settings };
  elements.showOverlay.checked = Boolean(next.showOverlay);
  elements.autoTranslate.checked = Boolean(next.autoTranslate);
  elements.sourceLang.value = next.sourceLang;
  elements.targetLang.value = next.targetLang;
  elements.ocrApiKey.value = next.ocrApiKey;
  syncCustomSelect(elements.sourceLang);
  syncCustomSelect(elements.targetLang);
}

function readDraftFromForm() {
  draftSettings = {
    showOverlay: elements.showOverlay.checked,
    autoTranslate: elements.autoTranslate.checked,
    sourceLang: elements.sourceLang.value,
    targetLang: elements.targetLang.value,
    ocrApiKey: elements.ocrApiKey.value.trim()
  };
}

function syncDirtyState() {
  readDraftFromForm();
  const hasChanges = JSON.stringify(savedSettings) !== JSON.stringify(draftSettings);
  setSaveState(hasChanges ? 'Unsaved changes' : 'Saved locally', hasChanges ? 'warning' : 'ready');
  elements.saveButton.disabled = !hasChanges;
}

async function loadSettings() {
  setSaveState('Loading...');
  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.GET_SETTINGS
    });
    savedSettings = { ...DEFAULT_SETTINGS, ...data.settings };
    draftSettings = { ...savedSettings };
    applySettings(savedSettings);
    syncDirtyState();
  } catch (error) {
    setSaveState(error?.message || 'Unable to load settings.', 'error');
  }
}

async function runSmokeHook() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('smoke') !== 'ensure-content') {
    return;
  }

  const url = params.get('url');
  if (!url) {
    document.body.dataset.smokeResult = 'error';
    document.body.dataset.smokeError = 'Missing smoke url.';
    return;
  }

  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.ENSURE_CONTENT_SCRIPT,
      payload: { url }
    });
    document.body.dataset.smokeResult = 'ok';
    document.body.dataset.smokeTabId = String(data.tabId || '');
  } catch (error) {
    document.body.dataset.smokeResult = 'error';
    document.body.dataset.smokeError = error?.message || 'Smoke hook failed.';
  }
}

async function saveAllSettings(settings, successMessage = 'Saved') {
  setSaveState('Saving...');
  try {
    for (const [key, value] of Object.entries(settings)) {
      await sendRuntimeMessageWithRetry({
        type: MESSAGE_TYPES.SET_SETTING,
        payload: { key, value }
      });
    }
    savedSettings = { ...settings };
    draftSettings = { ...settings };
    applySettings(savedSettings);
    setSaveState(successMessage, 'saved');
    syncDirtyState();
  } catch (error) {
    setSaveState(error?.message || 'Save failed.', 'error');
  }
}

populateLanguageOptions();
enhanceCustomSelects([
  elements.sourceLang,
  elements.targetLang
]);

[
  elements.showOverlay,
  elements.autoTranslate,
  elements.sourceLang,
  elements.targetLang,
  elements.ocrApiKey
].forEach((element) => {
  const eventName = element.tagName === 'INPUT' && element.type !== 'checkbox' ? 'input' : 'change';
  element.addEventListener(eventName, () => {
    syncDirtyState();
  });
});

elements.saveButton.addEventListener('click', async () => {
  readDraftFromForm();
  await saveAllSettings(draftSettings);
});

elements.resetButton.addEventListener('click', async () => {
  const confirmed = window.confirm('Reset all settings to defaults?');
  if (!confirmed) {
    return;
  }

  draftSettings = { ...DEFAULT_SETTINGS };
  applySettings(draftSettings);
  await saveAllSettings(draftSettings, 'Defaults restored');
});

await loadSettings();
await runSmokeHook();
