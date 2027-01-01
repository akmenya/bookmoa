// Normalize the ISBN-10 values returned by some catalogues before looking up a print edition.
function checkDigit(prefix: string) {
  const sum = [...prefix].reduce((n, digit, i) => n + Number(digit) * (i % 2 ? 3 : 1), 0);
  return String((10 - sum % 10) % 10);
}

export function isbn13(input?: string) {
  const value = input?.replace(/[-\s]/g, '').toUpperCase() ?? '';
  if (/^97[89]\d{10}$/.test(value) && checkDigit(value.slice(0,12)) === value[12]) return value;
  if (!/^\d{9}[0-9X]$/.test(value)) return '';
  const sum = [...value].reduce((n, c, i) => n + (c === 'X' ? 10 : Number(c)) * (10 - i), 0);
  if (sum % 11) return '';
  const prefix = '978' + value.slice(0,9);
  return prefix + checkDigit(prefix);
}
