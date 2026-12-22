export type Racer = { name: string; clicks: number; current: string; status: string; finishMs: number | null; host: boolean; me: boolean };
export type RaceView = { code: string; from: string; to: string; rules: string; startsAt: number | null; isHost: boolean; joined: boolean; racers: Racer[] };
