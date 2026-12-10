import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

/** Tiny persisted boolean flags with change subscriptions. */
const listeners = new Map<string, Set<(v: boolean) => void>>();
const cache = new Map<string, boolean>();

export async function setFlag(key: string, value: boolean) {
  cache.set(key, value);
  await AsyncStorage.setItem(`kinmap.flag.${key}`, value ? '1' : '0');
  listeners.get(key)?.forEach((fn) => fn(value));
}

export function useFlag(key: string): boolean | null {
  const [value, setValue] = useState<boolean | null>(cache.has(key) ? cache.get(key)! : null);
  useEffect(() => {
    let alive = true;
    if (!cache.has(key)) {
      AsyncStorage.getItem(`kinmap.flag.${key}`).then((v) => {
        const b = v === '1';
        cache.set(key, b);
        if (alive) setValue(b);
      });
    }
    const set = listeners.get(key) ?? new Set();
    set.add(setValue);
    listeners.set(key, set);
    return () => {
      alive = false;
      set.delete(setValue);
    };
  }, [key]);
  return value;
}
