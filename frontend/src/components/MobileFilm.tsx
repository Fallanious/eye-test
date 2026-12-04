import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import '../styles/mobile-plays.css';

export type MobileFilmHandle = { playSource: (source: string) => void };

export default function MobileFilm({ source, label, onPlaying, ref }: {
  source?: string; label: string; onPlaying?: (playing: boolean) => void; ref?: Ref<MobileFilmHandle>;
}) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const slider = useRef<HTMLInputElement>(null);
  const scrubbing = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const assigned = useRef('');

  function setPlayState(next: boolean) {
    setPlaying(next);
    onPlaying?.(next);
  }

  function play(el: HTMLVideoElement) {
    setError('');
    if (el.error) el.load();
    void el.play().catch(err => {
      if (err.name !== 'AbortError') setError('Playback could not start. Tap Play to retry.');
    });
  }

  useImperativeHandle(ref, () => ({
    playSource(next: string) {
      const el = video.current;
      if (!el) return;
      // Setting src again restarts the request and cancels the tap-to-play call.
      if (assigned.current !== next) {
        assigned.current = next;
        setLoading(true);
        el.src = next;
      } else {
        el.currentTime = 0;
      }
      play(el);
    },
  }), []);

  useEffect(() => {
    const el = video.current;
    if (!el || !source) return;
    if (assigned.current !== source) {
      assigned.current = source;
      el.src = source;
    }
    const syncControls = () => { el.controls = document.fullscreenElement === el; };
    el.addEventListener('fullscreenchange', syncControls);
    return () => el.removeEventListener('fullscreenchange', syncControls);
  }, [source]);

  useEffect(() => {
    const el = video.current;
    const range = slider.current;
    if (!el || !range) return;
    const media = el;
    const input = range;
    let frame = 0;
    function syncPosition() {
      if (scrubbing.current || media.seeking) return;
      input.value = String(media.currentTime / media.duration || 0);
      input.style.setProperty('--played', input.value);
    }
    function tick() {
      syncPosition();
      if (!media.paused) frame = requestAnimationFrame(tick);
    }
    function startClock() {
      cancelAnimationFrame(frame);
      tick();
    }
    el.addEventListener('playing', startClock);
    el.addEventListener('timeupdate', syncPosition);
    el.addEventListener('seeked', syncPosition);
    startClock();
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('playing', startClock);
      el.removeEventListener('timeupdate', syncPosition);
      el.removeEventListener('seeked', syncPosition);
    };
  }, [source]);

  function fullscreen() {
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
    else void el.requestFullscreen?.().catch(() => setError('Fullscreen unavailable.'));
  }

  if (!source) return null;
  return <div className="mobile-film">
    <div className="mobile-screen">
      <video ref={video} playsInline preload="auto" aria-label={label}
        onLoadStart={() => { setLoading(true); setPlayState(false); setError(''); }}
        onWaiting={() => setLoading(true)}
        onLoadedData={() => setLoading(false)} onCanPlay={() => setLoading(false)}
        onSeeked={e => setLoading(e.currentTarget.readyState < 2)}
        onPlaying={() => { setLoading(false); setPlayState(true); }} onPause={() => setPlayState(false)} onEnded={() => setPlayState(false)}
        onError={() => { setLoading(false); setPlayState(false); setError('Could not load this play. Tap Play to retry.'); }}
        onClick={({ currentTarget: el }) => el.paused ? play(el) : el.pause()}
      />
      {loading && !error && <span className="film-loading" role="status">Loading clip…</span>}
    </div>
    <div className="mobile-timeline">
      <input ref={slider} aria-label="Seek through play" type="range" min="0" max="1" step="0.001" defaultValue="0"
        onPointerDown={e => {
          scrubbing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onLostPointerCapture={() => { scrubbing.current = false; }}
        onInput={e => {
          const range = e.currentTarget;
          range.style.setProperty('--played', range.value);
          const el = video.current;
          if (el && Number.isFinite(el.duration)) el.currentTime = range.valueAsNumber * el.duration;
        }} />
    </div>
    <div className="mobile-controls">
      <button onClick={() => {
        const el = video.current;
        if (el) { if (el.paused) play(el); else el.pause(); }
      }}>{playing ? 'Pause' : 'Play'}</button>
      <button onClick={() => {
        const el = video.current;
        if (el) { el.currentTime = 0; play(el); }
      }}>↻ Replay</button>
      <button onClick={fullscreen}>Fullscreen</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
