export interface PrngStream {
  readonly seed: number;
  readonly name: string;
  next: () => number;
  int: (min: number, max: number) => number;
  float: (min: number, max: number) => number;
  bool: (probability?: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  shuffle: <T>(items: readonly T[]) => T[];
}

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function mulberry32(initialSeed: number): () => number {
  let state = initialSeed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStream(seed: number, name: string): PrngStream {
  const normalizedSeed = Math.trunc(seed);
  const streamSeed = fnv1a32(`${normalizedSeed}::${name}`);
  const rng = mulberry32(streamSeed);

  const next = (): number => rng();

  const int = (min: number, max: number): number => {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    return lo + Math.floor(next() * (hi - lo + 1));
  };

  const float = (min: number, max: number): number => {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return lo + next() * (hi - lo);
  };

  const bool = (probability = 0.5): boolean => next() < probability;

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) {
      throw new Error(`PRNG stream '${name}' tidak dapat memilih dari array kosong.`);
    }
    const idx = Math.floor(next() * items.length);
    return items[idx] as T;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i] as T;
      copy[i] = copy[j] as T;
      copy[j] = tmp;
    }
    return copy;
  };

  return {
    seed: normalizedSeed,
    name,
    next,
    int,
    float,
    bool,
    pick,
    shuffle,
  };
}
