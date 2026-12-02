export function genericFields({ title, text }) {
  if (typeof title !== 'string' || typeof text !== 'string') return null;
  title = title.trim();
  text = text.trim();
  return title && title.length <= 120 && text && text.length <= 4000 ? { title, text } : null;
}

export const genericFieldsError = 'Introduce un título de hasta 120 caracteres y un texto de hasta 4000.';

export function publicationFeedItem({ kind, date, revision, title, text }) {
  return kind === 'generica' ? { kind, revision, title, text } : { kind, date, revision };
}
