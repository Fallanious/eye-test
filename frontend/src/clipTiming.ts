// Opt in per tab. Only diagnostic requests use the separate timing URL.
if (new URLSearchParams(location.search).has('clipTiming')) {
  sessionStorage.setItem('clipTiming', new URLSearchParams(location.search).get('clipTiming') || '1');
}

export const clipTimingEnabled = sessionStorage.getItem('clipTiming') === '1';

if (clipTimingEnabled) {
  const isClip = (path: string) => /\/clips\/\d+\/?$/.test(path);
  let click = -Infinity;
  document.addEventListener('click', e => { click = e.timeStamp; }, true);

  const loads = new WeakMap<HTMLVideoElement, number>();
  document.addEventListener('loadstart', e => {
    const video = e.target;
    if (!(video instanceof HTMLVideoElement) || !(video.currentSrc || video.src)) return;
    const path = new URL(video.currentSrc || video.src).pathname;
    if (!isClip(path)) return;
    const start = e.timeStamp;
    loads.set(video, start);
    const input = start >= click && start - click < 1500 ? click : undefined;
    const report = (event: string, at: number) => {
      if (loads.get(video) !== start) return;
      console.info('[clip]', event, {
        path, atMs: Math.round(at), fromLoadStartMs: Math.round(at - start),
        fromRecentClickMs: input === undefined ? null : Math.round(at - input),
      });
    };
    video.addEventListener('loadeddata', event => report('data ready', event.timeStamp), { once: true });
    video.requestVideoFrameCallback?.((_, frame) => report('first frame', frame.expectedDisplayTime));
  }, true);

  new PerformanceObserver(list => {
    for (const item of list.getEntries()) {
      const r = item as PerformanceResourceTiming;
      const path = new URL(r.name, location.href).pathname;
      if (!isClip(path)) continue;
      const phases = Object.fromEntries((r.serverTiming ?? []).map(m => [m.name, m.description || m.duration]));
      console.info('[clip] request', {
        path, startMs: Math.round(r.startTime),
        toFirstByteMs: r.responseStart ? Math.round(r.responseStart - r.startTime) : null,
        receiveMs: r.responseStart ? Math.round(r.responseEnd - r.responseStart) : null,
        transferBytes: r.transferSize, ...phases,
      });
    }
  }).observe({ entryTypes: ['resource'] });
}
