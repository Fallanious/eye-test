import { useEffect, useRef, useState, type Ref } from 'react';
import { playerClipUrl } from '../api';
import { positiveId, useBrowseParams } from '../hooks/useBrowseParams';
import type { usePlayerClips } from '../hooks/usePlayerClips';
import { PLAYER_FILTERS } from '../playLabels';
import type { BrowserPlayer, PlayerClip } from '../types';
import { cardColors } from '../teamTheme';
import '../styles/mobile-plays.css';

function detail(clip: PlayerClip) {
  const period = clip.period > 4 ? `OT${clip.period - 4}` : `Q${clip.period}`;
  return `${clip.matchup} · ${period} · ${clip.game_clock}`;
}

export default function MobilePlays({ player, queue, role, clutch, endRef }: {
  player: BrowserPlayer; queue: ReturnType<typeof usePlayerClips>; role: string; clutch: boolean; endRef: Ref<HTMLLIElement>;
}) {
  const { params, update } = useBrowseParams();
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const slider = useRef<HTMLInputElement>(null);
  const scrubbing = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const { clips, hasMore, loadMore, loadingMore } = queue;
  // A play can be credited to the player in multiple roles.
  const plays = [...new Map(clips.map(clip => [clip.id, clip])).values()];
  const id = positiveId(params.get('clip')) ?? plays[0]?.id;
  const active = plays.find(clip => clip.id === id);
  // A tiny media fragment cues the first frame in paused iPhone Safari.
  const sourceFor = (clipId: number) => playerClipUrl(player.id, clipId) + '#t=0.001';
  const src = id ? sourceFor(id) : undefined;
  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    if (el.getAttribute('src') !== src) el.src = src;
    const syncControls = () => { el.controls = document.fullscreenElement === el; };
    el.addEventListener('fullscreenchange', syncControls);
    return () => el.removeEventListener('fullscreenchange', syncControls);
  }, [src]);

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
  }, [src]);

  function play(el: HTMLVideoElement) {
    setError('');
    if (el.error) el.load();
    void el.play().catch(err => {
      if (err.name !== 'AbortError') setError('Playback could not start. Tap Play to retry.');
    });
  }

  function select(clip: PlayerClip) {
    const el = video.current;
    if (!el) return;
    // Start on the same element during the gesture so Safari can play audio.
    if (clip.id !== id) {
      setLoading(true);
      el.src = sourceFor(clip.id);
    } else {
      el.currentTime = 0;
    }
    play(el);
    update({ clip: String(clip.id), clipRole: clip.role }, true);
  }

  function fullscreen() {
    const el = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!el) return;
    if (el.webkitEnterFullscreen) el.webkitEnterFullscreen();
    else void el.requestFullscreen?.().catch(() => setError('Fullscreen unavailable.'));
  }

  return <section className="mobile-plays" style={cardColors(player.team || '')}>
    <h1>{player.full_name}</h1>
    {src && <div className="mobile-film">
      <div className="mobile-screen">
        <video ref={video} playsInline preload="auto" aria-label={active?.description || 'Selected play'}
          onLoadStart={() => { setLoading(true); setPlaying(false); setError(''); }}
          onWaiting={() => setLoading(true)}
          onLoadedData={() => setLoading(false)} onCanPlay={() => setLoading(false)}
          onSeeked={e => setLoading(e.currentTarget.readyState < 2)}
          onPlaying={() => { setLoading(false); setPlaying(true); }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
          onError={() => { setLoading(false); setPlaying(false); setError('Could not load this play. Tap Play to retry.'); }}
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
    </div>}
    <div className="mobile-filters" role="group" aria-label="Filter plays">
      <h2>Plays</h2>
      <select aria-label="Play type" value={role} onChange={e => update({ role: e.target.value, clip: '', clipRole: '' })}>
        {PLAYER_FILTERS.map(f => <option key={f.role} value={f.role}>{f.label}</option>)}
      </select>
      <button aria-pressed={clutch} onClick={() => update({ clutch: clutch ? '' : '1', clip: '', clipRole: '' })}>Clutch</button>
    </div>
    {queue.error && <p role="alert">{queue.error}</p>}
    {queue.loading && <p role="status">Loading plays…</p>}
    {!queue.loading && !plays.length && !queue.error && <p>No plays in this group.</p>}
    <ul className="pb-list" aria-label="Player plays">
      {plays.map(clip => <li key={clip.id}>
        <button className="mobile-row" aria-current={clip.id === id} onClick={() => select(clip)}>
          <span><strong>{clip.description}</strong><small>{detail(clip)}</small></span>
          <span>{clip.id === id && (playing ? 'Playing · ' : 'Selected · ')}{clip.duration_label}</span>
        </button>
      </li>)}
      {hasMore && <li ref={endRef}>
        <button disabled={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading…' : 'More plays'}</button>
      </li>}
    </ul>
  </section>;
}
