// src/ui/cue.ts
// A soft tone and a short vibration when the timer ends. Both are off or on in Settings, and both
// fail quietly where the device does not allow them.
export function playCue(opts: { sound: boolean; vibration: boolean }): void {
  if (opts.vibration) {
    try { navigator.vibrate?.(200); } catch { /* not supported */ }
  }
  if (opts.sound) {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.value = 440;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.65);
      osc.onended = () => { void ctx.close(); };
    } catch { /* not supported */ }
  }
}
