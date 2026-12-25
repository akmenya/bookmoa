// Group nearby hues so white paper, black lettering and photographic shadows
// don't overwhelm a smaller, brightly printed detail on the jacket.
export function sampleAccent(pixels: Uint8ClampedArray) {
  const bins = Array.from({length: 24}, () => 0);
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = pixels.subarray(i, i + 4);
    const high = Math.max(r, g, b);
    const chroma = high - Math.min(r, g, b);
    if (alpha < 128 || high < 65 || chroma < 32) continue;
    const hue = high === r ? (g - b) / chroma
      : high === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma;
    bins[(Math.round(hue * 4) + 24) % 24] += chroma ** 2;
  }
  const best = Math.max(...bins);
  return best ? `hsl(${bins.indexOf(best) * 15} 75% 55%)` : undefined;
}
