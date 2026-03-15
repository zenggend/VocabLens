import { MESSAGE_TYPES } from '../../shared/messaging/contracts.js';
import { sendRuntimeMessageWithRetry } from '../../shared/messaging/runtime.js';
import { COLLECTIONS } from '../../shared/types/models.js';
import { enhanceCustomSelects } from '../../shared/ui/custom-select.js';
import { formatRelativeDate } from '../../shared/utils/text.js';

const SORT_OPTIONS = Object.freeze({
  RECENT: 'recent',
  FREQUENCY: 'frequency',
  ALPHA_ASC: 'alpha-asc',
  ALPHA_DESC: 'alpha-desc'
});

const FILTER_OPTIONS = Object.freeze({
  ALL: 'all',
  WORDS: COLLECTIONS.WORDS,
  PHRASES: COLLECTIONS.PHRASES
});

const elements = {
  search: document.getElementById('search'),
  sort: document.getElementById('sort'),
  list: document.getElementById('list'),
  title: document.getElementById('list-title'),
  status: document.getElementById('status-line'),
  visibleCount: document.getElementById('visible-count'),
  wordCount: document.getElementById('word-count'),
  phraseCount: document.getElementById('phrase-count'),
  refreshButton: document.getElementById('refresh-library'),
  openSettingsButton: document.getElementById('open-settings'),
  filterButtons: [...document.querySelectorAll('[data-filter]')]
};

const state = {
  items: [],
  query: '',
  filter: FILTER_OPTIONS.ALL,
  sortBy: SORT_OPTIONS.RECENT
};

enhanceCustomSelects([elements.sort]);

function setStatus(message, tone = 'muted') {
  elements.status.textContent = message;
  elements.status.dataset.tone = tone;
}

function getFilteredItems() {
  const query = state.query.trim().toLowerCase();

  let next = state.items.filter((item) => {
    if (state.filter !== FILTER_OPTIONS.ALL && item.collection !== state.filter) {
      return false;
    }

    if (!query) {
      return true;
    }

    return item.key.toLowerCase().includes(query)
      || String(item.translation || '').toLowerCase().includes(query);
  });

  if (state.sortBy === SORT_OPTIONS.FREQUENCY) {
    next = next.sort((left, right) => (right.count || 0) - (left.count || 0));
  } else if (state.sortBy === SORT_OPTIONS.ALPHA_ASC) {
    next = next.sort((left, right) => left.key.localeCompare(right.key));
  } else if (state.sortBy === SORT_OPTIONS.ALPHA_DESC) {
    next = next.sort((left, right) => right.key.localeCompare(left.key));
  } else {
    next = next.sort((left, right) => (right.updatedAt || 0) - (left.updatedAt || 0));
  }

  return next;
}

function getTitle() {
  if (state.filter === FILTER_OPTIONS.WORDS) {
    return 'Saved words';
  }

  if (state.filter === FILTER_OPTIONS.PHRASES) {
    return 'Saved phrases';
  }

  return 'All saved entries';
}

function render() {
  const filtered = getFilteredItems();
  const wordCount = state.items.filter((item) => item.collection === COLLECTIONS.WORDS).length;
  const phraseCount = state.items.filter((item) => item.collection === COLLECTIONS.PHRASES).length;

  elements.visibleCount.textContent = String(filtered.length);
  elements.wordCount.textContent = String(wordCount);
  elements.phraseCount.textContent = String(phraseCount);
  elements.title.textContent = getTitle();

  elements.filterButtons.forEach((button) => {
    button.classList.toggle('is-active', button.dataset.filter === state.filter);
  });

  elements.list.textContent = '';

  if (!filtered.length) {
    const empty = document.createElement('article');
    empty.className = 'empty-state';
    empty.innerHTML = `
      <strong>No matches found</strong>
      <p>Try another filter or search phrase, or save more text from the overlay first.</p>
    `;
    elements.list.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of filtered) {
    const article = document.createElement('article');
    article.className = 'entry-card';
    article.dataset.key = item.key;
    article.dataset.collection = item.collection;
    article.innerHTML = `
      <div class="entry-head">
        <div class="entry-copy">
          <span class="entry-type">${item.collection === COLLECTIONS.WORDS ? 'Word' : 'Phrase'}</span>
          <strong class="entry-key"></strong>
          <p class="entry-translation"></p>
        </div>
        <div class="entry-meta">
          <span class="meta-chip">Seen x${item.count || 0}</span>
          <span class="meta-chip">${formatRelativeDate(item.updatedAt)}</span>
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
  setStatus('Loading deck...');

  try {
    const [words, phrases] = await Promise.all([
      sendRuntimeMessageWithRetry({
        type: MESSAGE_TYPES.GET_ALL,
        payload: {
          collection: COLLECTIONS.WORDS,
          sortBy: 'recent'
        }
      }),
      sendRuntimeMessageWithRetry({
        type: MESSAGE_TYPES.GET_ALL,
        payload: {
          collection: COLLECTIONS.PHRASES,
          sortBy: 'recent'
        }
      })
    ]);

    state.items = [
      ...(words.items || []).map((item) => ({ ...item, collection: COLLECTIONS.WORDS })),
      ...(phrases.items || []).map((item) => ({ ...item, collection: COLLECTIONS.PHRASES }))
    ];

    setStatus(`Loaded ${state.items.length} saved entries.`);
    render();
  } catch (error) {
    state.items = [];
    setStatus(error?.message || 'Unable to load the deck.', 'error');
    render();
  }
}

async function deleteItem(collection, key) {
  try {
    await sendRuntimeMessageWithRetry({
      type: MESSAGE_TYPES.DELETE_ITEM,
      payload: { collection, key }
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

elements.filterButtons.forEach((button) => {
  button.addEventListener('click', () => {
    state.filter = button.dataset.filter;
    render();
  });
});

elements.search.addEventListener('input', (event) => {
  state.query = event.target.value;
  render();
});

elements.sort.addEventListener('change', (event) => {
  state.sortBy = event.target.value;
  render();
});

elements.refreshButton.addEventListener('click', () => {
  void loadItems();
});

elements.openSettingsButton.addEventListener('click', () => chrome.runtime.openOptionsPage());

elements.list.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  const card = event.target.closest('.entry-card');
  const key = card?.dataset.key;
  const collection = card?.dataset.collection;

  if (!action || !key || !collection) {
    return;
  }

  if (action === 'copy') {
    void copyItem(key);
    return;
  }

  if (action === 'delete') {
    void deleteItem(collection, key);
  }
});

await loadItems();
