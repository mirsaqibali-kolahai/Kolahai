// Browser-only calls are made after the admin presses Enable chime.
let context: AudioContext | null = null;
export async function enableOrderChime(): Promise<boolean> {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    context ??= new Ctor();
    if (context.state !== "running") await context.resume();
    return context.state === "running";
  } catch { return false; }
}
export function playOrderChime(): void {
  if (!context || context.state !== "running") return;
  try {
    const now = context.currentTime;
    for (const [offset, frequency] of [[0, 660], [0.18, 880]] as const) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = "sine";
      tone.frequency.setValueAtTime(frequency, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.35);
      tone.connect(gain).connect(context.destination);
      tone.start(now + offset);
      tone.stop(now + offset + 0.36);
    }
  } catch { /* The visual alert still works when the browser suspends audio. */ }
}
