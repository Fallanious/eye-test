import QuarterFilter from './QuarterFilter';
import { useRef, useState } from 'react';
import { gameClipUrl, type GameScope } from '../api';
import { positiveId, useBrowseParams } from '../hooks/useBrowseParams';
import { GAME_FILTERS, PLAY_LABELS, playLabel } from '../playLabels';
import type { BrowserTeam, GameClip, GameClipPage, TeamGame } from '../types';
import { teamName } from '../teamTheme';
import GamePlayerFilter from './GamePlayerFilter';
import MobileFilm, { type MobileFilmHandle } from './MobileFilm';

type FilmTeam = Pick<BrowserTeam, 'id' | 'abbr' | 'name'>;
type FilmGame = Pick<TeamGame, 'id' | 'date' | 'season' | 'home' | 'away'>;

function periodLabel(period: number) { return period <= 4 ? `Q${period}` : period === 5 ? 'OT' : `${period - 4}OT`; }

export default function MobileGamePlays({ team, game, scope, categories, players, page, loading, error, retry, more }: {
  team: FilmTeam; game: FilmGame; scope: GameScope; categories: string[]; players: number[];
  page: GameClipPage | null; loading: boolean; error: string; retry: () => void; more: () => Promise<void>;
}) {
  const { params, update } = useBrowseParams();
  const film = useRef<MobileFilmHandle>(null);
  const [playing, setPlaying] = useState(false);
  const clips = page?.clips ?? [];
  const clutch = params.get('clutch') === '1';
  const category = categories.length > 1 ? 'multiple' : categories[0] ?? '';
  const id = positiveId(params.get('clip')) ?? clips[0]?.id;
  const active = clips.find(clip => clip.id === id);
  const sourceFor = (clipId: number) => gameClipUrl(team.id, game.id, clipId) + '#t=0.001';
  const title = scope === 'both' ? `${teamName(game.away)} at ${teamName(game.home)}` : (game.home === team.abbr ? `vs ${teamName(game.away)}` : `at ${teamName(game.home)}`);

  function select(clip: GameClip) {
    film.current?.playSource(sourceFor(clip.id));
    update({ clip: String(clip.id) }, true);
  }

  return <section className="mobile-plays">
    <h1>{title}</h1>
    <small>{game.date} · {scope === 'both' ? 'Both teams' : teamName(team.abbr)}</small>
    <MobileFilm ref={film} source={id ? sourceFor(id) : undefined} label={active?.description || 'Selected play'} onPlaying={setPlaying} />
    <div className="mobile-filters" role="group" aria-label="Filter plays">
      <h2>Plays {page?.total}</h2>
      <select aria-label="Play type" value={category} onChange={e => update({ category: e.target.value ? [e.target.value] : [], clip: '' })}>
        {categories.length > 1 && <option disabled value="multiple">{categories.map(playLabel).join(' + ')}</option>}
        <option value="">{PLAY_LABELS.all}</option>
        {GAME_FILTERS.map(item => <option key={item.category} value={item.category}>{item.label}</option>)}
      </select>
      <QuarterFilter />
      <GamePlayerFilter scope={scope} team={{ id: team.id, name: team.name || teamName(team.abbr) }} gameId={game.id} selected={players} onChange={ids => update({ player: ids.map(String), clip: '' })} />
      <button aria-pressed={clutch} onClick={() => update({ clutch: clutch ? '' : '1', clip: '' })}>Clutch</button>
    </div>
    {error && <p role="alert">{error} {!clips.length && <button onClick={retry}>Retry</button>}</p>}
    {loading && !page && <p role="status">Loading plays…</p>}
    {!loading && !clips.length && !error && <p>No plays in this group.</p>}
    <ul className="pb-list" aria-label="Game plays">
      {clips.map(clip => <li key={clip.id}>
        <button className="mobile-row" aria-current={clip.id === id ? true : undefined} onClick={() => select(clip)}>
          <span><strong>{clip.description}</strong><small>{periodLabel(clip.period)} · {clip.game_clock}{clip.categories.length ? ` · ${clip.categories.map(playLabel).join(' · ')}` : ''}</small></span>
          <span>{clip.id === id && (playing ? 'Playing · ' : 'Selected · ')}{clip.duration_label}</span>
        </button>
      </li>)}
      {page?.cursor != null && <li>
        <button disabled={loading} onClick={() => void more()}>{loading ? 'Loading…' : 'More plays'}</button>
      </li>}
    </ul>
  </section>;
}
