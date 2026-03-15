import { MESSAGE_TYPES } from '../../shared/messaging/contracts.js';
import { sendRuntimeMessageWithRetry } from '../../shared/messaging/runtime.js';
import { COLLECTIONS, SORT_MODES } from '../../shared/types/models.js';
import { enhanceCustomSelects } from '../../shared/ui/custom-select.js';
import { tabsCreate } from '../../shared/utils/chrome-api.js';
import { formatRelativeDate } from '../../shared/utils/text.js';

const elements = {
  search: document.getElementById('search'),
  sort: document.getElementById('sort'),
  list: document.getElementById('list'),
  title: document.getElementById('list-title'),
  visibleCount: document.getElementById('visible-count'),
  repeatCount: document.getElementById('repeat-count'),
  status: document.getElementById('status-line'),
  openLibraryButton: document.getElementById('open-library'),
  clearButton: document.getElementById('clear-all'),
  openSettingsButton: document.getElementById('open-settings'),
  tabs: [...document.querySelectorAll('[data-tab]')]
};

const state = {
  collection: COLLECTIONS.WORDS,
  sortBy: SORT_MODES.RECENT,
  items: [],
  query: '',
  busy: false
};

enhanceCustomSelects([elements.sort]);

function setStatus(message, tone = 'muted') {
  elements.status.textContent = message;
  elements.status.dataset.tone = tone;
}

function setBusy(value) {
  state.busy = value;
  document.body.dataset.busy = value ? 'true' : 'false';
}

function getFilteredItems() {
  const query = state.query.trim().toLowerCase();
  if (!query) {
    return state.items;
  }

  return state.items.filter((item) => {
    return item.key.toLowerCase().includes(query) || String(item.translation || '').toLowerCase().includes(query);
  });
}

function render() {
  const filtered = getFilteredItems();
  const totalRepeats = filtered.reduce((sum, item) => sum + (item.count || 0), 0);

  elements.visibleCount.textContent = String(filtered.length);
  elements.repeatCount.textContent = String(totalRepeats);
  elements.title.textContent = state.collection === COLLECTIONS.WORDS ? 'Words' : 'Phrases';

  elements.tabs.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.tab === state.collection);
  });

  elements.list.textContent = '';

  if (!filtered.length) {
    const empty = document.createElement('article');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <strong>No entries yet</strong>
      <p>Select text on any page, save it from the overlay, and your deck will start filling up here.</p>
    `;
    elements.list.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of filtered) {
    const article = document.createElement('article');
    article.className = 'entry-card';
    article.dataset.key = item.key;
    article.innerHTML = `
      <div class="entry-top">
        <div class="entry-copy">
          <strong class="entry-key"></strong>
          <p class="entry-translation"></p>
        </div>
        <div class="entry-meta">
          <span class="count-chip">x${item.count || 0}</span>
          <span class="updated-at">${formatRelativeDate(item.updatedAt)}</span>
        </div>
      </div>
      <div class="entry-actions">
        <button type="button" class="mini-button" data-action="copy">Copy key</button>
        <button type="button" class="mini-button danger" data-action="delete">Delete</button>
      </div>
    `;
    article.querySelector('.entry-key').textContent = item.key;
    article.querySelector('.entry-translation').textContent = item.translation || 'No saved translation yet';
    fragment.appendChild(article);
  }

  elements.list.appendChild(fragment);
}

async function loadItems() {
  setBusy(true);
  setStatus('Loading deck...');

  try {
    const data = await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.GET_ALL,
      payload: {
        collection: state.collection,
        sortBy: state.sortBy
      }
    });
    state.items = data.items || [];
    setStatus(`Loaded ${state.items.length} entries.`);
    render();
  } catch (error) {
    state.items = [];
    setStatus(error?.message || 'Unable to load the deck.', 'error');
    render();
  } finally {
    setBusy(false);
  }
}

async function openLibraryPage() {
  try {
    await tabsCreate({
      url: chrome.runtime.getURL('src/ui/library/library.html')
    });
    window.close();
  } catch (error) {
    setStatus(error?.message || 'Unable to open the deck view.', 'error');
  }
}

async function clearAll() {
  const confirmed = window.confirm('Are you sure?');
  if (!confirmed) {
    return;
  }

  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.CLEAR_ALL
    });
    setStatus('Deck cleared.');
    await loadItems();
  } catch (error) {
    setStatus(error?.message || 'Unable to clear the deck.', 'error');
  }
}

async function deleteItem(key) {
  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.DELETE_ITEM,
      payload: {
        collection: state.collection,
        key
      }
    });
    setStatus('Entry deleted.');
    await loadItems();
  } catch (error) {
    setStatus(error?.message || 'Delete failed.', 'error');
  }
}

async function copyItem(key) {
  try {
    await navigator.clipboard.writeText(key);
    setStatus('Key copied.');
  } catch {
    setStatus('Clipboard copy failed.', 'error');
  }
}

elements.tabs.forEach((button) => {
  button.addEventListener('click', () => {
    state.collection = button.dataset.tab;
    loadItems();
  });
});

elements.search.addEventListener('input', (event) => {
  state.query = event.target.value;
  render();
});

elements.sort.addEventListener('change', (event) => {
  state.sortBy = event.target.value;
  loadItems();
});

elements.openLibraryButton.addEventListener('click', () => {
  void openLibraryPage();
});
elements.clearButton.addEventListener('click', clearAll);
elements.openSettingsButton.addEventListener('click', () => chrome.runtime.openOptionsPage());

elements.list.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  const key = event.target.closest('.entry-card')?.dataset.key;
  if (!action || !key) {
    return;
  }

  if (action === 'copy') {
    void copyItem(key);
    return;
  }

  if (action === 'delete') {
    void deleteItem(key);
  }
});

await loadItems();
