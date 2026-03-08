

## Problem

The Scribble drawing canvas has a **stale closure bug**. The `draw` callback uses `useCallback` with `isDrawing` and `currentStroke` as dependencies, but after `startDrawing` sets state, React hasn't re-rendered yet, so the `onMouseMove` handler still references the old `draw` closure where `isDrawing` is `false`. This causes drawing to silently fail.

Additionally, the resize effect recreates the canvas dimensions on every stroke change (because `renderStrokes` is in its dependency array), which clears and redraws everything unnecessarily.

## Fix

Rewrite the drawing logic to use **refs** instead of state for real-time drawing data, and only use state for the committed strokes list:

1. **Use refs for drawing state** -- `isDrawingRef`, `currentStrokeRef` to avoid stale closures in mouse/touch handlers
2. **Direct canvas rendering** -- draw incrementally during mouse move instead of clearing and redrawing the entire canvas on every point
3. **Decouple resize from render** -- resize effect only depends on `strokes` (committed), not on the constantly-changing render callback
4. **Simplify callbacks** -- remove `useCallback` wrappers that created the closure issues; use stable ref-based handlers instead

### File changes

**`src/components/games/Scribble.tsx`** -- Full rewrite of drawing logic:
- Replace `isDrawing` state + `currentStroke` state with refs
- `startDrawing`: set refs, draw initial dot on canvas directly
- `draw`: read from refs, append point, draw line segment directly (no full re-render)
- `stopDrawing`: push ref stroke into `strokes` state, clear refs
- `renderAllStrokes`: only called on undo/clear/resize -- full canvas redraw from `strokes` array
- Keep existing UI (colors, brush sizes, header) unchanged

