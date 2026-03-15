const instances = new Map();

function closeOtherSelects(exceptSelect) {
  for (const [select, instance] of instances) {
    if (select !== exceptSelect) {
      instance.close();
    }
  }
}

function findEnabledOptions(optionButtons) {
  return optionButtons.filter((button) => !button.disabled);
}

function createOptionButton(option, select) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'vl-select-option';
  button.role = 'option';
  button.dataset.value = option.value;
  button.textContent = option.textContent;
  button.disabled = option.disabled;
  button.tabIndex = -1;

  if (option.selected) {
    button.classList.add('is-selected');
    button.setAttribute('aria-selected', 'true');
  } else {
    button.setAttribute('aria-selected', 'false');
  }

  button.addEventListener('click', () => {
    if (option.disabled) {
      return;
    }

    select.value = option.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    select.dispatchEvent(new Event('input', { bubbles: true }));
  });

  return button;
}

function positionMenu(shell, menu) {
  shell.classList.remove('is-up');

  const rect = shell.getBoundingClientRect();
  const menuHeight = Math.min(menu.scrollHeight, 320);
  const hasRoomBelow = window.innerHeight - rect.bottom > menuHeight + 16;
  const hasRoomAbove = rect.top > menuHeight + 16;

  if (!hasRoomBelow && hasRoomAbove) {
    shell.classList.add('is-up');
  }
}

export function enhanceCustomSelect(select) {
  if (!select || instances.has(select)) {
    return instances.get(select) || null;
  }

  select.classList.add('vl-native-select');

  const shell = document.createElement('div');
  shell.className = 'vl-select';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'vl-select-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const value = document.createElement('span');
  value.className = 'vl-select-value';

  const caret = document.createElement('span');
  caret.className = 'vl-select-caret';
  caret.setAttribute('aria-hidden', 'true');

  trigger.append(value, caret);

  const menu = document.createElement('div');
  menu.className = 'vl-select-menu';
  menu.hidden = true;
  menu.setAttribute('role', 'listbox');

  const list = document.createElement('div');
  list.className = 'vl-select-list';
  menu.appendChild(list);

  select.after(shell);
  shell.append(select, trigger, menu);

  let optionButtons = [];

  function focusSelectedOption() {
    const selected = optionButtons.find((button) => button.classList.contains('is-selected') && !button.disabled);
    const fallback = findEnabledOptions(optionButtons)[0];
    (selected || fallback)?.focus();
  }

  function close({ restoreFocus = false } = {}) {
    shell.classList.remove('is-open', 'is-up');
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) {
      trigger.focus();
    }
  }

  function open() {
    closeOtherSelects(select);
    menu.hidden = false;
    positionMenu(shell, menu);
    shell.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => {
      positionMenu(shell, menu);
      focusSelectedOption();
    });
  }

  function toggle() {
    if (menu.hidden) {
      open();
      return;
    }

    close({ restoreFocus: true });
  }

  function refresh() {
    const selectedOption = select.options[select.selectedIndex] || select.options[0];
    value.textContent = selectedOption?.textContent || '';
    trigger.disabled = select.disabled;
    trigger.dataset.empty = selectedOption ? 'false' : 'true';

    list.textContent = '';
    optionButtons = [...select.options].map((option) => createOptionButton(option, select));
    list.append(...optionButtons);
  }

  trigger.addEventListener('click', () => {
    if (select.disabled) {
      return;
    }

    toggle();
  });

  trigger.addEventListener('keydown', (event) => {
    if (select.disabled) {
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      open();
    }
  });

  menu.addEventListener('keydown', (event) => {
    const enabledOptions = findEnabledOptions(optionButtons);
    const currentIndex = enabledOptions.indexOf(document.activeElement);

    if (event.key === 'Escape') {
      event.preventDefault();
      close({ restoreFocus: true });
      return;
    }

    if (event.key === 'Tab') {
      close();
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      enabledOptions[0]?.focus();
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      enabledOptions.at(-1)?.focus();
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      enabledOptions[Math.min(currentIndex + 1, enabledOptions.length - 1)]?.focus();
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      enabledOptions[Math.max(currentIndex - 1, 0)]?.focus();
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      document.activeElement?.click();
      close({ restoreFocus: true });
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!shell.contains(event.target)) {
      close();
    }
  });

  window.addEventListener('resize', () => {
    if (!menu.hidden) {
      positionMenu(shell, menu);
    }
  });

  select.addEventListener('change', () => {
    refresh();
    close();
  });

  const instance = { refresh, open, close };
  instances.set(select, instance);
  refresh();
  return instance;
}

export function enhanceCustomSelects(selects) {
  return selects.map((select) => enhanceCustomSelect(select)).filter(Boolean);
}

export function syncCustomSelect(select) {
  instances.get(select)?.refresh();
}
