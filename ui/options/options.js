import { MESSAGE } from '../../shared/messaging.js';

document.addEventListener('DOMContentLoaded', () => {
  const showOverlayEl = document.getElementById('showOverlay');
  const autoTranslateEl = document.getElementById('autoTranslate');
  const sourceLangEl = document.getElementById('sourceLang');
  const targetLangEl = document.getElementById('targetLang');
  const saveNgramsEl = document.getElementById('saveNgramsForPhrases');
  const ocrApiKeyEl = document.getElementById('ocrApiKey');
  const ocrLangEl = document.getElementById('ocrLang');

  // Populate language options
  const languages = [
    { code: 'auto', name: 'Auto' },
    { code: 'en', name: 'English' },
    { code: 'es', name: 'Spanish' },
    { code: 'fr', name: 'French' },
    { code: 'de', name: 'German' },
    { code: 'ru', name: 'Russian' },
    { code: 'zh', name: 'Chinese' },
    { code: 'ja', name: 'Japanese' },
    { code: 'ko', name: 'Korean' },
    { code: 'it', name: 'Italian' },
    { code: 'pt', name: 'Portuguese' },
    { code: 'tr', name: 'Turkish' },
    { code: 'uk', name: 'Ukrainian' }
  ];
  languages.forEach((lang) => {
    const opt1 = document.createElement('option');
    opt1.value = lang.code;
    opt1.textContent = `${lang.name} (${lang.code})`;
    sourceLangEl.appendChild(opt1);
    const opt2 = document.createElement('option');
    opt2.value = lang.code;
    opt2.textContent = `${lang.name} (${lang.code})`;
    targetLangEl.appendChild(opt2);
  });

  // Load existing settings
  chrome.runtime.sendMessage({ type: MESSAGE.GET_SETTINGS }, (res) => {
    const s = res && res.settings ? res.settings : {};
    showOverlayEl.checked = !!s.showOverlay;
    autoTranslateEl.checked = !!s.autoTranslate;
    sourceLangEl.value = s.sourceLang || 'auto';
    targetLangEl.value = s.targetLang || 'en';
    saveNgramsEl.checked = !!s.saveNgramsForPhrases;
    ocrApiKeyEl.value = s.ocrApiKey || '';
    ocrLangEl.value = s.ocrLang || 'eng';
  });

  function saveSetting(key, value) {
    chrome.runtime.sendMessage({ type: MESSAGE.SET_SETTING, key, value });
  }

  showOverlayEl.addEventListener('change', () => saveSetting('showOverlay', showOverlayEl.checked));
  autoTranslateEl.addEventListener('change', () => saveSetting('autoTranslate', autoTranslateEl.checked));
  sourceLangEl.addEventListener('change', () => saveSetting('sourceLang', sourceLangEl.value));
  targetLangEl.addEventListener('change', () => saveSetting('targetLang', targetLangEl.value));
  saveNgramsEl.addEventListener('change', () => saveSetting('saveNgramsForPhrases', saveNgramsEl.checked));
  ocrApiKeyEl.addEventListener('input', () => saveSetting('ocrApiKey', ocrApiKeyEl.value.trim()));
  ocrLangEl.addEventListener('input', () => saveSetting('ocrLang', ocrLangEl.value.trim()));
});