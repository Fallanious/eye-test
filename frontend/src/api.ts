import { clipTimingEnabled } from './clipTiming';
import type { ScheduledGame, BrowserPlayer, PlayerLibrary, PlayerClipPage, TeamGame, BrowserTeam, GameClipPage } from "./types";
const BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/$/, '');
async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, init);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function fetchPlayerLibrary(page?: { league?: string; cursor?: number | null; team?: string; q?: string }): Promise<PlayerLibrary> {
  const params = new URLSearchParams();
  if (page?.cursor) params.set('cursor', String(page.cursor));
  if (page?.league) params.set('league_id', page.league);
  if (page?.team) params.set('team', page.team);
  if (page?.q) params.set('q', page.q);
  const query = params.toString();
  return fetchJSON(`/api/players${query ? `?${query}` : ''}`);
}

export function fetchPlayer(id: number, signal: AbortSignal, league?: string) {
  return fetchJSON<BrowserPlayer>(`/api/players/${id}${league ? `?league_id=${encodeURIComponent(league)}` : ''}`, { signal });
}

export async function fetchPlayerClips(playerId: number, page?: { cursor?: number | null; role?: string; subtype?: string; quarter?: string; clutch?: boolean }, signal?: AbortSignal): Promise<PlayerClipPage> {
  const params = new URLSearchParams();
  if (page?.cursor) params.set('cursor', String(page.cursor));
  if (page?.quarter) params.set('quarter', page.quarter);
  if (page?.clutch) params.set('clutch', '1');
  if (page?.subtype) params.set('shot_subtype', page.subtype);
  if (page?.role) params.set('role', page.role);
  const query = params.toString();
  return fetchJSON(`/api/players/${playerId}/clips${query ? `?${query}` : ''}`, { signal });
}

export function playerClipUrl(playerId: number, clipId: number): string {
  return `${BASE}/api/players/${playerId}/clips/${clipId}${clipTimingEnabled ? '?clipTiming=1' : ''}`;
}


export function fetchTeams(signal?: AbortSignal) {
  return fetchJSON<{ teams: BrowserTeam[] }>('/api/teams', { signal });
}
export function fetchTeamGames(teamId: number, cursor?: number | null, signal?: AbortSignal) {
  return fetchJSON<{ games: TeamGame[]; cursor: number | null }>(`/api/teams/${teamId}/games${cursor ? `?cursor=${cursor}` : ''}`, { signal });
}
export function fetchSchedule(date: string, signal: AbortSignal) {
  return fetchJSON<{ games: ScheduledGame[]; incomplete: boolean }>(`/api/games?date=${date}`, { signal });
}
export function fetchClipDates(year: number, signal: AbortSignal) {
  return fetchJSON<{ dates: string[] }>(`/api/games/clip-dates?year=${year}`, { signal });
}

export type GameScope = 'team' | 'both';
export type GamePlayer = { id: number; full_name: string };

export function fetchGamePlayers(teamId: number, gameId: number, signal: AbortSignal, scope: GameScope = 'team') {
  return fetchJSON<{ players: GamePlayer[] }>(`/api/teams/${teamId}/games/${gameId}/players?scope=${scope}`, { signal });
}

export function fetchGameClips(teamId: number, gameId: number, options: {
  scope: GameScope; categories?: string[]; clutch?: boolean; quarter?: string; players?: number[];
  cursor?: number | null; signal?: AbortSignal; clipId?: number;
}) {
  const { scope, categories = [], clutch, quarter, players = [], cursor, signal, clipId } = options;
  const params = new URLSearchParams({ scope, categories: categories.join(',') });
  if (clipId) params.set('clip', String(clipId));
  for (const id of players) params.append('player', String(id));
  if (quarter) params.set('quarter', quarter);
  if (clutch) params.set('clutch', '1');
  if (cursor) params.set('cursor', String(cursor));
  return fetchJSON<GameClipPage>(`/api/teams/${teamId}/games/${gameId}/clips?${params}`, { signal });
}
export function gameClipUrl(teamId: number, gameId: number, clipId: number) {
  return `${BASE}/api/teams/${teamId}/games/${gameId}/clips/${clipId}${clipTimingEnabled ? '?clipTiming=1' : ''}`;
}
