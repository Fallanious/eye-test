import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import '../styles/mobile-plays.css';

const HIDE_AFTER_MS = 1500;

export type MobileFilmHandle = { playSource: (source: string) => void };

export default function MobileFilm({ source, label, onPlaying, ref }: {
  source?: string; label: string; onPlaying?: (playing: boolean) => void; ref?: Ref<MobileFilmHandle>;
}) {
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const hideTimer = useRef(0);
  const slider = useRef<HTMLInputElement>(null);
  const scrubbing = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const assigned = useRef('');

  function setPlayState(next: boolean) {
    setPlaying(next);
    onPlaying?.(next);
  }

  // Restart the countdown. Controls stay up while paused or scrubbing.
  function hideControlsSoon() {
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (video.current && !video.current.paused && !scrubbing.current) setShowControls(false);
    }, HIDE_AFTER_MS);
  }

  function toggleControls() {
    setShowControls(!showControls);
    hideControlsSoon();
  }

  useEffect(() => () => window.clearTimeout(hideTimer.current), []);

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

  function togglePlayback() {
    const el = video.current;
    if (!el) return;
    if (el.paused) play(el);
    else el.pause();
  }

  function fullscreen() {
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
    else void el.requestFullscreen?.().catch(() => setError('Fullscreen unavailable.'));
  }

  if (!source) return null;
  return <div className="mobile-film">
    <div className="mobile-screen" data-controls={showControls ? 'shown' : 'hidden'}>
      <video ref={video} playsInline preload="auto" aria-label={label}
        onLoadStart={() => { setLoading(true); setPlayState(false); setShowControls(true); setError(''); }}
        onWaiting={() => setLoading(true)}
        onLoadedData={() => setLoading(false)} onCanPlay={() => setLoading(false)}
        onSeeked={e => setLoading(e.currentTarget.readyState < 2)}
        onPlaying={() => { setLoading(false); setPlayState(true); hideControlsSoon(); }}
        onPause={() => { setPlayState(false); setShowControls(true); }} onEnded={() => { setPlayState(false); setShowControls(true); }}
        onError={() => { setLoading(false); setPlayState(false); setShowControls(true); setError('Could not load this play. Tap Play to retry.'); }}
        onClick={toggleControls}
      />
      {loading && !error && <span className="film-loading" role="status">Loading clip…</span>}
      <div className="mobile-controls" onClick={hideControlsSoon}>
        <button aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlayback}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={playing ? 'M5 4h5v16H5zM14 4h5v16h-5z' : 'M6 3v18l15-9z'} />
          </svg>
        </button>
        <button aria-label="Replay" onClick={() => {
          const el = video.current;
          if (el) { el.currentTime = 0; play(el); }
        }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 4v6h6M4 10a8 8 0 1 1 1 6" />
          </svg>
        </button>
        <button aria-label="Fullscreen" onClick={fullscreen}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M4 10V5h5m6 0h5v5m0 4v5h-5m-6 0H4v-5" />
          </svg>
        </button>
      </div>
      <input ref={slider} className="mobile-scrubber" aria-label="Seek through play" type="range" min="0" max="1" step="0.001" defaultValue="0"
        onPointerDown={e => {
          scrubbing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onLostPointerCapture={() => { scrubbing.current = false; hideControlsSoon(); }}
        onInput={e => {
          const range = e.currentTarget;
          range.style.setProperty('--played', range.value);
          hideControlsSoon();
          const el = video.current;
          if (el && Number.isFinite(el.duration)) el.currentTime = range.valueAsNumber * el.duration;
        }} />
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
