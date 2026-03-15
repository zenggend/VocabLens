/*
 * messaging.js
 *
 * Defines a set of message types used for communication between the
 * background/service worker, content scripts, popup and options pages. Using
 * constants avoids typos and makes it easier to manage message contracts.
 */

export const MESSAGE = {
  TRANSLATE: 'TRANSLATE',           // Request translation of text
  TRANSLATE_RESULT: 'TRANSLATE_RESULT', // Response with translation
  SAVE_VOCAB: 'SAVE_VOCAB',         // Save word/phrase to vocabulary
  GET_ALL: 'GET_ALL',               // Retrieve all words or phrases
  DELETE_ITEM: 'DELETE_ITEM',       // Delete a vocabulary item
  CLEAR_ALL: 'CLEAR_ALL',           // Clear all vocabulary
  GET_SETTINGS: 'GET_SETTINGS',     // Retrieve settings
  SET_SETTING: 'SET_SETTING',       // Update a setting
  OCR_IMAGE_URL: 'OCR_IMAGE_URL',   // Perform OCR on image URL
  OCR_RESULT: 'OCR_RESULT',         // Result of OCR processing
  SPEAK: 'SPEAK',                   // Text-to-speech request
  PING: 'PING'                      // Simple keep-alive/ping
  ,
  START_OCR: 'START_OCR'           // Instruct content script to show OCR overlay and begin scanning
};