type Collections<T> = { [K in keyof T]: { id: string }[] };

/**
 * Combina dos ediciones simultáneas de los datos de la empresa, registro por registro.
 * Parte de `latest` (lo guardado por otra persona) y le aplica lo que cambió entre
 * `base` y `mine`. Si ambos editaron el mismo registro, queda la edición propia.
 */
export function mergeChanges<T extends Collections<T>>(base: T, mine: T, latest: T): T {
  const merged = { ...latest };
  (Object.keys(mine) as (keyof T)[]).forEach(key => {
    if (mine[key] !== base[key]) merged[key] = mergeList(base[key], mine[key], latest[key]) as T[keyof T];
  });
  return merged;
}

function mergeList(base: { id: string }[], mine: { id: string }[], latest: { id: string }[]) {
  const before = new Map(base.map(item => [item.id, JSON.stringify(item)]));
  const kept = new Set(mine.map(item => item.id));
  const changed = new Map(mine.filter(item => before.get(item.id) !== JSON.stringify(item)).map(item => [item.id, item]));
  const present = new Set(latest.map(item => item.id));
  const added = [...changed.values()].filter(item => !present.has(item.id));
  return [...added, ...latest.filter(item => kept.has(item.id) || !before.has(item.id)).map(item => changed.get(item.id) ?? item)];
}
