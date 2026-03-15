import { MESSAGE } from '../../shared/messaging.js';

document.addEventListener('DOMContentLoaded', () => {
  const tabButtons = Array.from(document.querySelectorAll('.tab-btn'));
  const searchInput = document.getElementById('search');
  const sortSelect = document.getElementById('sort');
  const listContainer = document.getElementById('list');
  const exportBtn = document.getElementById('export-csv');
  const clearBtn = document.getElementById('clear-all');

  let currentTab = 'word';
  let allItems = [];

  // Set active tab styling
  function setActiveTab(tab) {
    currentTab = tab;
    tabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
  }

  // Fetch records from background based on current tab and sort
  function fetchItems() {
    chrome.runtime.sendMessage({
      type: MESSAGE.GET_ALL,
      target: currentTab,
      sortBy: sortSelect.value
    }, (res) => {
      if (chrome.runtime.lastError || !res) {
        allItems = [];
      } else {
        allItems = res.items || [];
      }
      applyFilterAndRender();
    });
  }

  // Filter by search query and render
  function applyFilterAndRender() {
    const q = (searchInput.value || '').toLowerCase();
    const filtered = allItems.filter((item) => {
      return item.key.toLowerCase().includes(q) || (item.translation || '').toLowerCase().includes(q);
    });
    renderList(filtered);
  }

  // Render list rows
  function renderList(items) {
    listContainer.innerHTML = '';
    if (!items.length) {
      const empty = document.createElement('div');
      empty.style.padding = '8px';
      empty.textContent = 'No entries';
      listContainer.appendChild(empty);
      return;
    }
    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'row';
      const textEl = document.createElement('div');
      textEl.className = 'text';
      textEl.textContent = item.key;
      const transEl = document.createElement('div');
      transEl.className = 'translation';
      transEl.textContent = item.translation || '';
      const countEl = document.createElement('div');
      countEl.className = 'count';
      countEl.textContent = item.count;
      const actionsEl = document.createElement('div');
      actionsEl.className = 'actions';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'copy';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(item.key).then(() => {
          copyBtn.textContent = 'Copied';
          setTimeout(() => {
            copyBtn.textContent = 'Copy';
          }, 1000);
        });
      });
      const deleteBtn = document.createElement('button');
      deleteBtn.className = 'delete';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: MESSAGE.DELETE_ITEM,
          typeKey: undefined,
          // unify param names for compatibility: provide type and key
          type: currentTab,
          key: item.key
        }, () => {
          fetchItems();
        });
      });
      actionsEl.appendChild(copyBtn);
      actionsEl.appendChild(deleteBtn);
      row.appendChild(textEl);
      row.appendChild(transEl);
      row.appendChild(countEl);
      row.appendChild(actionsEl);
      listContainer.appendChild(row);
    });
  }

  // Export all items (both words and phrases) to CSV
  function exportCsv() {
    // Request all words and phrases sequentially
    chrome.runtime.sendMessage({ type: MESSAGE.GET_ALL, target: 'word', sortBy: sortSelect.value }, (wordRes) => {
      chrome.runtime.sendMessage({ type: MESSAGE.GET_ALL, target: 'phrase', sortBy: sortSelect.value }, (phraseRes) => {
        const rows = [];
        const addRows = (arr, type) => {
          arr.forEach((it) => {
            const line = [type, it.key, it.translation || '', it.count || 0, new Date(it.updatedAt || 0).toISOString()];
            rows.push(line);
          });
        };
        addRows(wordRes?.items || [], 'word');
        addRows(phraseRes?.items || [], 'phrase');
        // Generate CSV string with proper escaping
        const csv = ['type,text,translation,count,updatedAt'];
        rows.forEach((row) => {
          const esc = row.map((value) => {
            const str = String(value);
            if (/[",\n]/.test(str)) {
              return '"' + str.replace(/"/g, '""') + '"';
            }
            return str;
          });
          csv.push(esc.join(','));
        });
        const blob = new Blob([csv.join('\n')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'vocab_lens_export.csv';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
          a.remove();
        }, 0);
      });
    });
  }

  // Clear all vocabulary after confirmation
  function clearAll() {
    if (!confirm('Are you sure you want to delete all entries?')) return;
    chrome.runtime.sendMessage({ type: MESSAGE.CLEAR_ALL }, () => {
      fetchItems();
    });
  }

  // Event listeners
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveTab(btn.dataset.tab);
      fetchItems();
    });
  });
  searchInput.addEventListener('input', () => {
    applyFilterAndRender();
  });
  sortSelect.addEventListener('change', () => {
    fetchItems();
  });
  exportBtn.addEventListener('click', exportCsv);
  clearBtn.addEventListener('click', clearAll);

  // Initial load
  setActiveTab(currentTab);
  fetchItems();
});