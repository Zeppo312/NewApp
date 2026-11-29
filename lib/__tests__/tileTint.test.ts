import { tileTintForScheme } from '@/lib/tileTint';

describe('tileTintForScheme', () => {
  it('keeps the pastel tint in light mode', () => {
    expect(tileTintForScheme('rgba(210, 235, 215, 0.6)', false)).toBe('rgba(210, 235, 215, 0.6)');
  });

  it('keeps only the hue with a low alpha in dark mode', () => {
    expect(tileTintForScheme('rgba(210, 235, 215, 0.6)', true)).toBe('rgba(210, 235, 215, 0.16)');
  });

  it('leaves unknown color formats untouched', () => {
    expect(tileTintForScheme('#FFEEDD', true)).toBe('#FFEEDD');
  });
});
