(async () => {
  if (document.documentElement.dataset.vocabLensBootstrapInjected === 'true') {
    return;
  }

  document.documentElement.dataset.vocabLensBootstrapInjected = 'true';

  try {
    await import(chrome.runtime.getURL('src/content/index.js'));
  } catch (error) {
    document.documentElement.dataset.vocabLensContentLoaded = 'error';
    document.documentElement.dataset.vocabLensContentError = String(error?.message || error);
    console.error('VocabLens content bootstrap failed.', error);
  }
})();
