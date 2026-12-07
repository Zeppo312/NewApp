import { splitLiquidGlassStyle } from '../liquidGlassStyle';

describe('splitLiquidGlassStyle', () => {
  it('moves padding and content layout into the glass container', () => {
    const { outerStyle, innerStyle } = splitLiquidGlassStyle({
      marginBottom: 16,
      width: '80%',
      minHeight: 104,
      borderRadius: 22,
      overflow: 'hidden',
      padding: 20,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    });

    expect(outerStyle).toEqual({
      marginBottom: 16,
      width: '80%',
      minHeight: 104,
      borderRadius: 22,
      overflow: 'hidden',
    });
    expect(innerStyle).toEqual({
      padding: 20,
      paddingHorizontal: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
    });
  });

  it('keeps self-positioning on the outer frame', () => {
    const { outerStyle, innerStyle } = splitLiquidGlassStyle({ alignSelf: 'center', flex: 1, margin: 8 });
    expect(outerStyle).toEqual({ alignSelf: 'center', flex: 1, margin: 8 });
    expect(innerStyle).toEqual({});
  });

  it('handles a missing style', () => {
    expect(splitLiquidGlassStyle(undefined)).toEqual({ outerStyle: {}, innerStyle: {} });
  });
});
