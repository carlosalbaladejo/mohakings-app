export const awards = {
  'pata-whisky': ['Pata Whisky', ''],
  'fat-ass': ['Fat Ass', ''],
  fumao: ['Fumao', ''],
  'the-wall': ['The Wall', '🧱'],
  'god-like': ['God Like', '⚡'],
};

export const mvpAward = ['MVP', '🏆'];

export function validAwards(items, required) {
  const mvps = items.filter(item => item.mvp === true).length;
  return (required ? mvps === 1 : mvps <= 1) &&
    items.filter(item => item.award != null).length <= 1 &&
    items.every(item => (item.mvp === undefined || typeof item.mvp === 'boolean') &&
      (item.award == null || (typeof item.award === 'string' && Object.hasOwn(awards, item.award))));
}

export const invalidAwards = 'Elige un MVP y, como máximo, un premio adicional.';
