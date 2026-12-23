import QuarterFilter from './QuarterFilter';
import { useRef, useState, type Ref, type ReactNode } from 'react';
import { playerClipUrl } from '../api';
import { positiveId, useBrowseParams } from '../hooks/useBrowseParams';
import type { usePlayerClips } from '../hooks/usePlayerClips';
import { PLAYER_FILTERS } from '../playLabels';
import type { BrowserPlayer, PlayerClip } from '../types';
import MobileFilm, { type MobileFilmHandle } from './MobileFilm';

function detail(clip: PlayerClip) {
  const period = clip.period > 4 ? `OT${clip.period - 4}` : `Q${clip.period}`;
  return `${clip.matchup} · ${period} · ${clip.game_clock}`;
}

export default function MobilePlays({ player, queue, role, clutch, shotFilter, changeRole, endRef }: {
  shotFilter: ReactNode; changeRole: (role: string) => void;
  player: BrowserPlayer; queue: ReturnType<typeof usePlayerClips>; role: string; clutch: boolean; endRef: Ref<HTMLLIElement>;
}) {
  const { params, update } = useBrowseParams();
  const film = useRef<MobileFilmHandle>(null);
  const [playing, setPlaying] = useState(false);
  const { clips, hasMore, loadMore, loadingMore } = queue;
  // A play can be credited to the player in multiple roles.
  const plays = [...new Map(clips.map(clip => [clip.id, clip])).values()];
  const id = positiveId(params.get('clip')) ?? plays[0]?.id;
  const active = plays.find(clip => clip.id === id);
  // A tiny media fragment cues the first frame in paused iPhone Safari.
  const sourceFor = (clipId: number) => playerClipUrl(player.id, clipId) + '#t=0.001';
  const src = id ? sourceFor(id) : undefined;

  function select(clip: PlayerClip) {
    // Start on the same element during the gesture so Safari can play audio.
    film.current?.playSource(sourceFor(clip.id));
    update({ clip: String(clip.id), clipRole: clip.role }, true);
  }

  return <section className="mobile-plays">
    <MobileFilm ref={film} source={src} label={active?.description || 'Selected play'} onPlaying={setPlaying} />
    <div className="mobile-filters" role="group" aria-label="Filter plays">
      <h2>Plays</h2>
      <select aria-label="Play type" value={role} onChange={e => changeRole(e.target.value)}>
        {PLAYER_FILTERS.map(f => <option key={f.role} value={f.role}>{f.label}</option>)}
      </select>
      {shotFilter}
      <QuarterFilter />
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
