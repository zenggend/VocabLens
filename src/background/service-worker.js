import { DEFAULT_SETTINGS, OCR_TRANSLATION_CHARS } from '../shared/config.js';
import { MESSAGE_TYPES, validateMessage } from '../shared/messaging/contracts.js';
import {
  createErrorResponse,
  createSuccessResponse,
  sendTabMessage
} from '../shared/messaging/runtime.js';
import { performOcrFromSource } from '../shared/ocr/ocr-client.js';
import { getSettings, setSetting, ensureSettingsDefaults } from '../shared/storage/settings-repo.js';
import {
  clearVocabulary,
  deleteVocabularyItem,
  getVocabularyCollection,
  saveVocabularyEntry
} from '../shared/storage/vocab-repo.js';
import { COLLECTIONS, SORT_MODES } from '../shared/types/models.js';
import { ERROR_CODES, createAppError, toAppError } from '../shared/utils/errors.js';
import {
  contextMenusRemoveAll,
  executeScriptFile,
  insertCssFile,
  permissionsContains,
  permissionsRequest,
  tabsGet,
  tabsQuery,
  ttsSpeak
} from '../shared/utils/chrome-api.js';
import { truncateForTranslation } from '../shared/utils/text.js';
import { detectLanguageForText } from '../shared/translator/detect-language.js';
import { translateText } from '../shared/translator/translate.js';

const CONTEXT_MENU_IDS = Object.freeze({
  TRANSLATE: 'translate-selection',
  OCR: 'scan-image'
});

async function createContextMenus() {
  await contextMenusRemoveAll();
  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.TRANSLATE,
    title: 'Translate with VocabLens',
    contexts: ['selection']
  });
  chrome.contextMenus.create({
    id: CONTEXT_MENU_IDS.OCR,
    title: 'Scan image with VocabLens (OCR)',
    contexts: ['image']
  });
}

async function bootstrapExtension() {
  await ensureSettingsDefaults();
  await createContextMenus();
}

async function injectContentLayer(tabId) {
  try {
    await insertCssFile(tabId, ['src/content/content.css']);
  } catch {
    // Ignore repeated CSS injection or unsupported tabs.
  }

  try {
    await executeScriptFile(tabId, ['src/content/bootstrap.js']);
  } catch {
    // Ignore tabs where scripts cannot be injected.
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void bootstrapExtension();
});

chrome.runtime.onStartup.addListener(() => {
  void bootstrapExtension();
});

async function ensureRemoteImagePermission(imageUrl) {
  if (!imageUrl || !/^https?:/i.test(imageUrl)) {
    return true;
  }

  const url = new URL(imageUrl);
  const originPattern = `${url.protocol}//${url.host}/*`;
  const contains = await permissionsContains([originPattern]);
  if (contains) {
    return true;
  }

  try {
    return await permissionsRequest([originPattern]);
  } catch {
    return false;
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (!tab?.id) {
    return;
  }

  if (info.menuItemId === CONTEXT_MENU_IDS.TRANSLATE) {
    void (async () => {
      await injectContentLayer(tab.id);
      await sendTabMessage(tab.id, {
        type: MESSAGE_TYPES.OPEN_SELECTION_OVERLAY,
        payload: {
          forceTranslate: true
        }
      }).catch(() => undefined);
    })();
    return;
  }

  if (info.menuItemId === CONTEXT_MENU_IDS.OCR) {
    void (async () => {
      const canUseRemoteFetch = await ensureRemoteImagePermission(info.srcUrl);
      await injectContentLayer(tab.id);
      await sendTabMessage(tab.id, {
        type: MESSAGE_TYPES.START_OCR_OVERLAY,
        payload: {
          imageUrl: info.srcUrl,
          canUseRemoteFetch
        }
      }).catch(() => undefined);
    })();
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== 'complete') {
    return;
  }

  if (!tab?.url || !/^https?:/i.test(tab.url)) {
    return;
  }

  void injectContentLayer(tabId);
});

chrome.tabs.onActivated.addListener(({ tabId }) => {
  void (async () => {
    try {
      const tab = await tabsGet(tabId);
      if (tab?.url && /^https?:/i.test(tab.url)) {
        await injectContentLayer(tabId);
      }
    } catch {
      // Ignore tabs that are unavailable.
    }
  })();
});

async function handleTranslate(message) {
  const payload = message.payload || {};
  const result = await translateText({
    text: payload.text,
    sourceLang: payload.sourceLang,
    targetLang: payload.targetLang
  });

  return createSuccessResponse(result);
}

async function handleSaveVocab(message) {
  const payload = message.payload || {};
  const saved = await saveVocabularyEntry({
    text: payload.text,
    translation: payload.translation,
    collection: payload.collection,
    kind: payload.kind
  });

  return createSuccessResponse(saved);
}

async function handleGetAll(message) {
  const payload = message.payload || {};
  const collection = payload.collection === COLLECTIONS.PHRASES
    ? COLLECTIONS.PHRASES
    : COLLECTIONS.WORDS;
  const sortBy = Object.values(SORT_MODES).includes(payload.sortBy)
    ? payload.sortBy
    : SORT_MODES.RECENT;

  const items = await getVocabularyCollection(collection, sortBy);
  return createSuccessResponse({ items });
}

async function handleDeleteItem(message) {
  const payload = message.payload || {};
  await deleteVocabularyItem(payload.collection, payload.key);
  return createSuccessResponse({ deleted: true });
}

async function handleClearAll() {
  await clearVocabulary();
  return createSuccessResponse({ cleared: true });
}

async function handleGetSettings() {
  const settings = await getSettings();
  return createSuccessResponse({ settings });
}

async function handleSetSetting(message) {
  const payload = message.payload || {};
  const settings = await setSetting(payload.key, payload.value);
  return createSuccessResponse({ settings });
}

async function handleOcr(message) {
  const payload = message.payload || {};

  if (!payload.base64Image && !payload.imageUrl) {
    throw createAppError(ERROR_CODES.VALIDATION, 'No image source provided.');
  }

  if (!payload.base64Image && !payload.canUseRemoteFetch) {
    throw createAppError(
      ERROR_CODES.PERMISSION_DENIED,
      'Image access was denied. Allow site access for OCR or use a same-page image.'
    );
  }

  const settings = await getSettings();
  const ocr = await performOcrFromSource({
    imageUrl: payload.imageUrl,
    base64Image: payload.base64Image,
    apiKey: settings.ocrApiKey
  });

  const snippet = truncateForTranslation(ocr.text, OCR_TRANSLATION_CHARS);
  let translation = null;
  let translationError = null;

  try {
    translation = await translateText({
      text: snippet.text,
      sourceLang: settings.sourceLang || DEFAULT_SETTINGS.sourceLang,
      targetLang: settings.targetLang || DEFAULT_SETTINGS.targetLang
    });
  } catch (error) {
    translationError = toAppError(error, {
      code: ERROR_CODES.TRANSLATION_UNAVAILABLE,
      message: 'Translation unavailable.'
    });
  }

  return createSuccessResponse({
    text: ocr.text,
    translation: translation?.translation || '',
    translationMeta: translation
      ? {
          fromCache: translation.fromCache,
          provider: translation.provider,
          sourceLangResolved: translation.sourceLangResolved
        }
      : null,
    translationTruncated: snippet.truncated,
    translationError
  });
}

async function handleSpeak(message) {
  const payload = message.payload || {};
  const text = String(payload.text ?? '').trim();
  if (!text) {
    throw createAppError(ERROR_CODES.VALIDATION, 'Nothing to speak.');
  }

  let language = payload.sourceLang;
  if (!language || language === 'auto') {
    try {
      language = await detectLanguageForText(text);
    } catch {
      language = '';
    }
  }

  await ttsSpeak(text, language ? { lang: language } : {});
  return createSuccessResponse({ spoken: true });
}

async function handleEnsureContentScript(message) {
  const payload = message.payload || {};
  let tabId = payload.tabId;

  if (!tabId && payload.url) {
    const tabs = await tabsQuery({ url: payload.url });
    tabId = tabs[0]?.id;
  }

  if (!tabId) {
    throw createAppError(ERROR_CODES.VALIDATION, 'Target tab was not found for content injection.');
  }

  await injectContentLayer(tabId);
  return createSuccessResponse({ tabId });
}

async function routeMessage(message) {
  switch (message.type) {
    case MESSAGE_TYPES.PING:
      return createSuccessResponse({ alive: true });
    case MESSAGE_TYPES.TRANSLATE:
      return await handleTranslate(message);
    case MESSAGE_TYPES.SAVE_VOCAB:
      return await handleSaveVocab(message);
    case MESSAGE_TYPES.GET_ALL:
      return await handleGetAll(message);
    case MESSAGE_TYPES.DELETE_ITEM:
      return await handleDeleteItem(message);
    case MESSAGE_TYPES.CLEAR_ALL:
      return await handleClearAll();
    case MESSAGE_TYPES.GET_SETTINGS:
      return await handleGetSettings();
    case MESSAGE_TYPES.SET_SETTING:
      return await handleSetSetting(message);
    case MESSAGE_TYPES.OCR_IMAGE_URL:
      return await handleOcr(message);
    case MESSAGE_TYPES.SPEAK_TEXT:
      return await handleSpeak(message);
    case MESSAGE_TYPES.ENSURE_CONTENT_SCRIPT:
      return await handleEnsureContentScript(message);
    default:
      throw createAppError(ERROR_CODES.VALIDATION, 'Unknown message type.');
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  void sender;

  if (!validateMessage(message)) {
    sendResponse(createErrorResponse(createAppError(ERROR_CODES.VALIDATION, 'Malformed message.')));
    return false;
  }

  void (async () => {
    try {
      const response = await routeMessage(message);
      sendResponse(response);
    } catch (error) {
      sendResponse(
        createErrorResponse(
          toAppError(error, {
            code: ERROR_CODES.INTERNAL,
            message: 'Unexpected background error.'
          })
        )
      );
    }
  })();

  return true;
});

void bootstrapExtension();
