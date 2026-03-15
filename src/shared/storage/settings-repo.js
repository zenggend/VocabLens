import { DEFAULT_SETTINGS, STORES } from '../config.js';
import { storageLocalSet } from '../utils/chrome-api.js';
import { getAllRecords, getRecord, putRecord } from './db.js';

export async function ensureSettingsDefaults() {
  const settings = await getSettings();
  await mirrorSettingsToLocal(settings);
  return settings;
}

export async function getSettings() {
  const records = await getAllRecords(STORES.SETTINGS);
  const settings = { ...DEFAULT_SETTINGS };

  for (const record of records) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, record.key)) {
      settings[record.key] = record.value;
    }
  }

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (!records.some((record) => record.key === key)) {
      await putRecord(STORES.SETTINGS, {
        key,
        value,
        updatedAt: Date.now()
      });
    }
  }

  return settings;
}

export async function getSetting(key) {
  const record = await getRecord(STORES.SETTINGS, key);
  if (record) {
    return record.value;
  }

  return DEFAULT_SETTINGS[key];
}

export async function setSetting(key, value) {
  await putRecord(STORES.SETTINGS, {
    key,
    value,
    updatedAt: Date.now()
  });

  const settings = await getSettings();
  await mirrorSettingsToLocal(settings);

  return settings;
}

export async function mirrorSettingsToLocal(settings) {
  await storageLocalSet(settings);
}
