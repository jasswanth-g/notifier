// Namespaced Redis key builder — every key is prefixed (default "pulse:").
import { storeConfig } from '../config/index';

export function k(...parts: (string | number)[]): string {
  return [storeConfig.prefix, ...parts].join(':');
}
