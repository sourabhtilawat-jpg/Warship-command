// Performance mode: a single switch (Settings > General) that trades eye-candy for frame rate on weak phones.
// Read at start-up (the page reloads when it is toggled): forces the Low preset, 0.75x resolution, and skips sea life, crew, aurora and ship animation mixers.
export const Perf = { on: (() => { try { return JSON.parse(localStorage.getItem('wc_settings') || '{}').perf === true; } catch { return false; } })() };
