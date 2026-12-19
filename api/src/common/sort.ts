// Tri alphabétique français, indépendant de la configuration de la base de données :
// ignore la casse et les accents (« Équipements » se range avec les E, pas après les Z)
const collator = new Intl.Collator('fr', {
  sensitivity: 'base',
  numeric: true,
});

export function sortByLabel<T>(items: T[], label: (item: T) => string): T[] {
  return [...items].sort((a, b) => collator.compare(label(a), label(b)));
}
