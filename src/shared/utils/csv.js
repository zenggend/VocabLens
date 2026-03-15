export function escapeCsvCell(value) {
  const text = String(value ?? '');
  if (!/[",\n\r]/.test(text)) {
    return text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function buildVocabularyCsv(words, phrases) {
  const rows = ['type,text,translation,count,updatedAt'];
  const append = (items, type) => {
    for (const item of items) {
      rows.push(
        [
          type,
          item.key,
          item.translation ?? '',
          item.count ?? 0,
          item.updatedAt ? new Date(item.updatedAt).toISOString() : ''
        ].map(escapeCsvCell).join(',')
      );
    }
  };

  append(words, 'word');
  append(phrases, 'phrase');

  return rows.join('\r\n');
}
