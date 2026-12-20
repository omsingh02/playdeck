import { useCallback, useEffect, useRef } from "react";
import { useFeedback } from "@/lib/feedback/useFeedback";

/**
 * Battleship-specific synthesized SFX. Uses the shared AudioContext, and routes
 * all sounds through a master gain so future features (ducking, mute) can hook
 * in. Sound and Haptics settings are enforced by useFeedback.
 */
export function useBattleshipAudio() {
  const { audio, vibrate } = useFeedback();
  const masterRef = useRef<GainNode | null>(null);

  const getCtx = useCallback(() => {
    const ctx = audio();
    if (!ctx) return null;
    // The master gain belongs to one context. Rebuild it if the shared context was replaced.
    if (!masterRef.current || masterRef.current.context !== ctx) {
      const m = ctx.createGain();
      m.gain.value = 0.9;
      m.connect(ctx.destination);
      masterRef.current = m;
    }
    return ctx;
  }, [audio]);

  // The context is shared with every other game, so only detach our own node.
  useEffect(() => {
    return () => {
      masterRef.current?.disconnect();
      masterRef.current = null;
    };
  }, []);

  /** Make a quick ADSR envelope on a gain node. */
  const envelope = (ctx: AudioContext, attack: number, decay: number, peak: number) => {
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  };

  const playPing = useCallback(() => {
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 920;
    const g = envelope(ctx, 0.005, 0.18, 0.08);
    osc.connect(g).connect(masterRef.current);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
  }, [getCtx]);

  // Each cue vibrates before it touches audio. Sound and Haptics are separate settings,
  // and Web Audio can be missing, so a haptic must never wait on a context.
  const playFire = useCallback(() => {
    vibrate(15);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    // Noise sweep "fwooom"
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.35, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2200, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(220, ctx.currentTime + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    src.connect(filter).connect(g).connect(masterRef.current);
    src.start();
  }, [getCtx, vibrate]);

  const playSplash = useCallback(() => {
    vibrate(20);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.25, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.05));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 700;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    src.connect(filter).connect(g).connect(masterRef.current);
    src.start();
  }, [getCtx, vibrate]);

  const playHit = useCallback(() => {
    vibrate([30, 20, 40]);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    // Thump
    const thump = ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(120, ctx.currentTime);
    thump.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.25);
    const tg = envelope(ctx, 0.005, 0.3, 0.35);
    thump.connect(tg).connect(masterRef.current);
    thump.start();
    thump.stop(ctx.currentTime + 0.35);
    // Crack
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.18, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.02));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 1800;
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.18, ctx.currentTime);
    cg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    src.connect(filter).connect(cg).connect(masterRef.current);
    src.start();
  }, [getCtx, vibrate]);

  const playSunk = useCallback(() => {
    vibrate([60, 40, 80, 40, 120]);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    [330, 277, 220].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const g = envelope(ctx, 0.02, 0.4, 0.12);
      const t0 = ctx.currentTime + i * 0.18;
      g.gain.cancelScheduledValues(t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      o.connect(g).connect(masterRef.current!);
      o.start(t0);
      o.stop(t0 + 0.5);
    });
  }, [getCtx, vibrate]);

  const playWin = useCallback(() => {
    vibrate([50, 30, 50, 30, 100]);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    [466, 587, 698, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.15;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
      o.connect(g).connect(masterRef.current!);
      o.start(t0);
      o.stop(t0 + 0.45);
    });
  }, [getCtx, vibrate]);

  const playLose = useCallback(() => {
    vibrate([120, 60, 120]);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    [349, 262].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = f;
      const g = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.35;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.15, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
      o.connect(g).connect(masterRef.current!);
      o.start(t0);
      o.stop(t0 + 0.6);
    });
  }, [getCtx, vibrate]);

  const playClick = useCallback(() => {
    vibrate(5);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = 720;
    const g = envelope(ctx, 0.003, 0.04, 0.05);
    o.connect(g).connect(masterRef.current);
    o.start();
    o.stop(ctx.currentTime + 0.05);
  }, [getCtx, vibrate]);

  const playError = useCallback(() => {
    vibrate([30, 20, 30]);
    const ctx = getCtx();
    if (!ctx || !masterRef.current) return;
    const o = ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(180, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 0.15);
    const g = envelope(ctx, 0.005, 0.15, 0.1);
    o.connect(g).connect(masterRef.current);
    o.start();
    o.stop(ctx.currentTime + 0.2);
  }, [getCtx, vibrate]);

  return { playPing, playFire, playSplash, playHit, playSunk, playWin, playLose, playClick, playError };
}
