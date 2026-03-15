export const MESSAGE_TYPES = Object.freeze({
  TRANSLATE: 'TRANSLATE',
  SAVE_VOCAB: 'SAVE_VOCAB',
  GET_ALL: 'GET_ALL',
  DELETE_ITEM: 'DELETE_ITEM',
  CLEAR_ALL: 'CLEAR_ALL',
  GET_SETTINGS: 'GET_SETTINGS',
  SET_SETTING: 'SET_SETTING',
  OCR_IMAGE_URL: 'OCR_IMAGE_URL',
  SPEAK_TEXT: 'SPEAK_TEXT',
  ENSURE_CONTENT_SCRIPT: 'ENSURE_CONTENT_SCRIPT',
  PING: 'PING',
  OPEN_SELECTION_OVERLAY: 'OPEN_SELECTION_OVERLAY',
  START_OCR_OVERLAY: 'START_OCR_OVERLAY'
});

export function isKnownMessageType(type) {
  return Object.values(MESSAGE_TYPES).includes(type);
}

export function validateMessage(message) {
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (!isKnownMessageType(message.type)) {
    return false;
  }

  return true;
}
