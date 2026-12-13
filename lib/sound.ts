import { getSettings, type Settings } from "./settings";

let context: AudioContext | null = null;

function tone(type: OscillatorType, from: number, to: number, seconds: number, delay = 0, gain = 1) {
  context ??= new AudioContext();
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + seconds);
  volume.gain.setValueAtTime((getSettings().volume / 100) * 0.4 * gain, start);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + seconds);
}

const CLICKS: Record<Exclude<Settings["clickSound"], "off">, () => void> = {
  click: () => tone("square", 1800, 500, 0.025),
  tick: () => tone("sine", 2600, 2200, 0.04),
  pop: () => tone("sine", 320, 880, 0.07),
  typewriter: () => {
    tone("square", 240, 90, 0.03);
    tone("triangle", 3200, 1400, 0.02, 0.012, 0.6);
  },
};

export function playClick(sound = getSettings().clickSound) {
  if (sound !== "off") CLICKS[sound]();
}

export function playFinish(force = false) {
  if (!force && !getSettings().finishSound) return;
  [523, 659, 784].forEach((note, i) => tone("triangle", note, note, 0.22, i * 0.09));
}
