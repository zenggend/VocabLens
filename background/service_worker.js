/*
 * service_worker.js
 *
 * Acts as the central hub for the VocabLens extension. It wires together the
 * storage, translation and OCR modules and responds to incoming messages from
 * content scripts, the popup and options page. It also sets up context
 * menus for translating selections and scanning images.
 */

import { translate } from '../shared/translator.js';
import {
  saveVocabulary,
  getAllWords,
  getAllPhrases,
  deleteVocabulary,
  clearAllVocabulary,
  getAllSettings,
  getSetting,
  setSetting,
  syncSettingsToLocalStorage
} from '../shared/storage.js';
import { performOCR } from '../shared/ocr.js';
import { MESSAGE } from '../shared/messaging.js';

// Create context menu items when the extension is installed or reloaded
async function createContextMenus() {
  try {
    await chrome.contextMenus.removeAll();
  } catch (e) {
    // Might fail if no menus exist
  }
  chrome.contextMenus.create({
    id: 'translate-selection',
    title: 'Translate with VocabLens',
    contexts: ['selection']
  });
  chrome.contextMenus.create({
    id: 'scan-image',
    title: 'Scan image with VocabLens (OCR)',
    contexts: ['image']
  });
}

// On installation or upgrade, initialise settings and context menus
chrome.runtime.onInstalled.addListener(async () => {
  await syncSettingsToLocalStorage();
  await createContextMenus();
});

// On startup, also sync settings and create context menus
chrome.runtime.onStartup.addListener(async () => {
  await syncSettingsToLocalStorage();
  await createContextMenus();
});

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id === undefined) return;
  if (info.menuItemId === 'translate-selection') {
    // Ask the content script to open the overlay and translate the current selection
    chrome.tabs.sendMessage(tab.id, { type: MESSAGE.TRANSLATE, contextMenu: true });
  } else if (info.menuItemId === 'scan-image') {
    // Tell the content script to start OCR overlay and scanning
    chrome.tabs.sendMessage(tab.id, { type: MESSAGE.START_OCR, url: info.srcUrl });
  }
});

// Message handler for all communication with background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case MESSAGE.TRANSLATE: {
        const { text, sourceLang, targetLang } = message;
        const result = await translate(text || '', sourceLang || 'auto', targetLang || 'en');
        sendResponse(result);
        break;
      }
      case MESSAGE.SAVE_VOCAB: {
        const { text, translation, isPhrase, kind } = message;
        await saveVocabulary(text, translation, !!isPhrase, kind || 'phrase');
        sendResponse({ success: true });
        break;
      }
      case MESSAGE.GET_ALL: {
        const { target, sortBy } = message; // target: 'word' or 'phrase'
        let records;
        if (target === 'phrase') {
          records = await getAllPhrases(sortBy || 'recent');
        } else {
          records = await getAllWords(sortBy || 'recent');
        }
        sendResponse({ items: records });
        break;
      }
      case MESSAGE.DELETE_ITEM: {
        const { type: itemType, key } = message;
        await deleteVocabulary(itemType === 'phrase' ? 'phrase' : 'word', key);
        sendResponse({ success: true });
        break;
      }
      case MESSAGE.CLEAR_ALL: {
        await clearAllVocabulary();
        sendResponse({ success: true });
        break;
      }
      case MESSAGE.GET_SETTINGS: {
        const settings = await getAllSettings();
        sendResponse({ settings });
        break;
      }
      case MESSAGE.SET_SETTING: {
        const { key, value } = message;
        await setSetting(key, value);
        // After setting, sync all settings for content scripts
        await syncSettingsToLocalStorage();
        sendResponse({ success: true });
        break;
      }
      case MESSAGE.OCR_IMAGE_URL: {
        const { url } = message;
        // Get OCR API key and language from settings
        const apiKey = await getSetting('ocrApiKey');
        const lang = await getSetting('ocrLang');
        const ocrResult = await performOCR(url, apiKey, lang || 'eng');
        if (ocrResult.error) {
          sendResponse({ error: ocrResult.error });
          break;
        }
        const fullText = ocrResult.text || '';
        // Translate first 1000 chars only
        const maxLength = 1000;
        const snippet = fullText.slice(0, maxLength);
        const settings = await getAllSettings();
        const translationResult = await translate(
          snippet,
          settings.sourceLang || 'auto',
          settings.targetLang || 'en'
        );
        sendResponse({
          text: fullText,
          translation: translationResult.translation || '',
          truncated: fullText.length > maxLength,
          error: translationResult.error
        });
        break;
      }
      case MESSAGE.SPEAK: {
        const { text, lang } = message;
        try {
          chrome.tts.speak(text || '', { lang: lang || 'en' });
          sendResponse({ success: true });
        } catch (e) {
          sendResponse({ success: false, error: e.message });
        }
        break;
      }
      case MESSAGE.PING: {
        sendResponse({ pong: true });
        break;
      }
      default:
        // Unknown message; ignore
        sendResponse({ error: 'Unknown message type' });
        break;
    }
  })();
  return true; // Keep the message channel open for async responses
});