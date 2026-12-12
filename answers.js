// Source keys remain unchanged (e.g. "AB"). Runtime selections use zero-based indices.
export function answerIndices(key, count = 6) {
  const letters = typeof key === 'string' ? key.toUpperCase().split('') : key;
  if (!Array.isArray(letters) || !letters.length || letters.length > count) throw new Error('Đáp án không hợp lệ');
  const indices = letters.map(letter => typeof letter === 'string' && /^[A-F]$/.test(letter) ? 'ABCDEF'.indexOf(letter) : -1);
  if (indices.some(i => i < 0 || i >= count) || new Set(indices).size !== indices.length) throw new Error('Đáp án không hợp lệ');
  return indices.sort((a,b) => a-b);
}
export function validSelection(value, count = 6, allowBlank = false) {
  if (value === -1 && allowBlank) return true;
  if (Number.isInteger(value)) return value >= 0 && value < count;
  return Array.isArray(value) && (allowBlank || value.length > 0) && value.length <= count &&
    value.every(i => Number.isInteger(i) && i >= 0 && i < count) && new Set(value).size === value.length;
}
export function selected(value) { return Array.isArray(value) ? value : Number.isInteger(value) && value >= 0 ? [value] : []; }
export function hasChoice(value, index) { return selected(value).includes(index); }
export function isCorrect(value, answer) {
  if (!validSelection(value) || !validSelection(answer)) return false;
  const choices = selected(value), correct = selected(answer);
  return choices.length === correct.length && correct.every(i => choices.includes(i));
}
export function toggleChoice(value, index, multiple) {
  if (!multiple) return index;
  const choices = selected(value);
  return (choices.includes(index) ? choices.filter(i => i !== index) : [...choices, index]).sort((a,b) => a-b);
}
export function answerLabel(value) { return selected(value).map(i => 'ABCDEF'[i]).join(', ') || 'Bỏ trống'; }
