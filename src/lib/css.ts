import type { CSSProperties } from "react";

type CssVars = Record<`--${string}`, string | number>;

/**
 * Builds an inline `style` object that carries CSS custom properties.
 * React's `CSSProperties` does not know `--name` keys, so this keeps the
 * one unavoidable cast in a single place instead of `as any` at every use.
 * Numbers stay unitless, which is what custom properties expect.
 */
export function cssVars(vars: CssVars, rest: CSSProperties = {}): CSSProperties {
  return { ...rest, ...vars } as CSSProperties;
}
