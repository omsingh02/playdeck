export {};

declare global {
  interface Window {
    /**
     * Safari before 14.1 only. Code reads it as a fallback when
     * `window.AudioContext` is missing, so it is typed as present.
     */
    webkitAudioContext: typeof AudioContext;
  }
}
