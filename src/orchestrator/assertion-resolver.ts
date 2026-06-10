import { expandEnv } from '../parser/md-parser.js';
import type { IBrowserEngine } from '../engine/interface.js';
import type { ClassifiedAssert } from '../types.js';

// Below this confidence a mechanical classification is not trusted and the
// assert routes to the AI evaluator. --strict-semantic raises the bar so that
// borderline classifications also get AI scrutiny (CI paranoid mode).
const CONFIDENCE_THRESHOLD = 0.7;
const STRICT_CONFIDENCE_THRESHOLD = 0.9;

// Default settle window for text-absent checks: long enough to catch a
// late-arriving toast, short enough not to erase the deterministic win.
const ABSENT_SETTLE_MS = 1500;

type ElementState = 'enabled' | 'disabled' | 'visible' | 'hidden';

function isElementState(value: string): value is ElementState {
  return value === 'enabled' || value === 'disabled' || value === 'visible' || value === 'hidden';
}

export type DetRoute =
  | { resolvable: true; classified: ClassifiedAssert }
  | { resolvable: false; reason: 'semantic' | 'low-confidence' | 'unclassified' };

export function routeAssert(
  classified: ClassifiedAssert | undefined,
  strictSemantic: boolean,
): DetRoute {
  if (!classified) return { resolvable: false, reason: 'unclassified' };
  if (classified.class === 'semantic' || classified.class === 'visual') {
    return { resolvable: false, reason: 'semantic' };
  }
  const threshold = strictSemantic ? STRICT_CONFIDENCE_THRESHOLD : CONFIDENCE_THRESHOLD;
  if (classified.confidence < threshold) {
    return { resolvable: false, reason: 'low-confidence' };
  }
  return { resolvable: true, classified };
}

// Thrown when a classification's params don't support a deterministic check.
// The caller demotes the assert to the AI evaluator (false-pass guard).
export class UnresolvableAssertError extends Error {}

function requireParam(classified: ClassifiedAssert, key: string): string {
  const value = classified.params[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new UnresolvableAssertError(
      `classification "${classified.class}" is missing param "${key}"`,
    );
  }
  return expandEnv(value.trim());
}

export async function resolveDeterministic(
  classified: ClassifiedAssert,
  engine: IBrowserEngine,
): Promise<boolean> {
  switch (classified.class) {
    case 'text-present':
      return engine.assertTextPresent(requireParam(classified, 'text'));
    case 'text-absent':
      return engine.assertTextAbsent(requireParam(classified, 'text'), ABSENT_SETTLE_MS);
    case 'url-contains':
      return engine.assertUrlContains(requireParam(classified, 'fragment'));
    case 'element-state': {
      const state = requireParam(classified, 'state').toLowerCase();
      if (!isElementState(state)) {
        throw new UnresolvableAssertError(`unknown element state "${state}"`);
      }
      return engine.assertElementState(requireParam(classified, 'target'), state);
    }
    case 'count': {
      const n = Number.parseInt(requireParam(classified, 'n'), 10);
      if (Number.isNaN(n) || n < 0) {
        throw new UnresolvableAssertError(`count param "n" is not a non-negative integer`);
      }
      return engine.assertCount(requireParam(classified, 'target'), n);
    }
    case 'semantic':
    case 'visual':
    default:
      throw new UnresolvableAssertError(`class "${classified.class}" has no deterministic check`);
  }
}
