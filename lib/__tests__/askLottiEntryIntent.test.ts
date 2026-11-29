import { classifyAskLottiInput, shoppingItemsToEntries } from '../askLotti/entryIntent';
import { detectShoppingList, splitShoppingText } from '../shoppingListText';

const userList = `Fussilini mit Tomatensoße
Nachos salzig
Käse zum überbacken
Nuggets
Baguette
Ofenkäse
Pudding
Kakoa`;

describe('shopping list text', () => {
  it('turns a pasted list into one shopping item per line', () => {
    const items = detectShoppingList(userList);
    expect(items?.map((item) => item.title)).toEqual([
      'Fussilini mit Tomatensoße',
      'Nachos salzig',
      'Käse zum überbacken',
      'Nuggets',
      'Baguette',
      'Ofenkäse',
      'Pudding',
      'Kakoa',
    ]);
    expect(items?.every((item) => item.category === 'food')).toBe(true);
  });

  it('parses bullets, quantities, units and a header line', () => {
    const items = detectShoppingList('Einkaufsliste:\n- 2x Milch\n• 500 g Mehl\n3 Eier\nWindeln Größe 3\nmilch');
    expect(items).toEqual([
      { title: 'Milch', quantityValue: 2, quantityUnit: null, category: 'food' },
      { title: 'Mehl', quantityValue: 500, quantityUnit: 'g', category: 'food' },
      { title: 'Eier', quantityValue: 3, quantityUnit: null, category: 'food' },
      { title: 'Windeln Größe 3', quantityValue: null, quantityUnit: null, category: 'diapers' },
    ]);
  });

  it('accepts an inline comma list after an explicit header', () => {
    expect(detectShoppingList('Auf die Einkaufsliste: Bananen, Feuchttücher und Brot')?.map((item) => [item.title, item.category])).toEqual([
      ['Bananen', 'food'],
      ['Feuchttücher', 'care'],
      ['Brot', 'food'],
    ]);
  });

  it('does not treat questions, sentences or tracking notes as a list', () => {
    expect(detectShoppingList('Wie viel sollte sie trinken?\nUnd wie oft?')).toBeNull();
    expect(detectShoppingList('Einkaufen gehen wir morgen')).toBeNull();
    expect(detectShoppingList('120 ml Fläschchen um 14:30\nWindel gewechselt um 15 Uhr')).toBeNull();
    expect(detectShoppingList('Sie hat heute sehr schlecht geschlafen und ist ständig aufgewacht, obwohl wir alles wie immer gemacht haben.\nWas können wir tun')).toBeNull();
    expect(detectShoppingList('Milch')).toBeNull();
  });

  it('splits any multi-line input for the shopping list screen', () => {
    expect(splitShoppingText('Milch\n\nBrot, frisch').map((item) => item.title)).toEqual(['Milch', 'Brot, frisch']);
  });
});

describe('Frag Lotti entry routing', () => {
  it('routes lists locally and entry requests to the parser', () => {
    expect(classifyAskLottiInput(userList)).toMatchObject({ kind: 'shoppingList' });
    expect(classifyAskLottiInput('Trag bitte ein: 120 ml Fläschchen um 14 Uhr')).toEqual({ kind: 'entry' });
    expect(classifyAskLottiInput('120 ml Fläschchen um 14:30')).toEqual({ kind: 'entry' });
    expect(classifyAskLottiInput('Setz Windeln auf die Einkaufsliste')).toEqual({ kind: 'entry' });
    expect(classifyAskLottiInput('Erinnere mich Freitag an den Kinderarzt')).toEqual({ kind: 'entry' });
  });

  it('keeps questions as questions', () => {
    expect(classifyAskLottiInput('Wie viel ml sollte ein Fläschchen um 14 Uhr haben?')).toBeNull();
    expect(classifyAskLottiInput('Wie war der Schlaf gestern?')).toBeNull();
    expect(classifyAskLottiInput('Sie schläft schlecht, was können wir tun')).toBeNull();
  });

  it('builds reviewable shopping suggestions', () => {
    const [entry] = shoppingItemsToEntries(
      [{ title: 'Milch', quantityValue: 2, quantityUnit: 'l', category: 'food' }],
      new Date(2026, 10, 7, 9, 5),
    );
    expect(entry).toMatchObject({
      type: 'shopping',
      start_local: '2026-11-07T09:05',
      shopping_title: 'Milch',
      shopping_quantity_value: 2,
      shopping_quantity_unit: 'l',
      shopping_category: 'food',
    });
  });
});
