export interface BrowserPlayer {
  id: number;
  bbref_id: string | null;
  full_name: string;
  position: string;
  jersey_number: string | null;
  headshot_url: string | null;
  team: string;
  clips: number;
  games: number;
}

export interface PlayerLibrary {
  season: string;
  seasons: string[];
  teams: string[];
  team_names: Record<string, string>;
  players: BrowserPlayer[];
  cursor: number | null;
  total: number;
}

export interface PlayerClipRole {
  role: string;
  label: string;
}

export interface PlayerClipPage {
  player: string;
  team: string;
  roles: PlayerClipRole[];
  clips: PlayerClip[];
  cursor: number | null;
}

export interface PlayerClip {
  shot_subtype: string | null;
  outcome: 'made' | 'missed' | null;
  id: number;
  role: string;
  role_label: string;
  description: string;
  period: number;
  game_clock: string;
  duration_label: string;
  video_start_s: number;
  video_end_s: number;
  bbref_id: string | null;
  game_date: string;
  season: string;
  matchup: string;
}

export interface BrowserTeam { id: number; abbr: string; name: string; league_id: string; games: number }
export interface TeamGame { id: number; date: string; season: string; home: string; away: string; clips: number; team_clips: number }
export interface GameClip { id: number; description: string; period: number; game_clock: string; duration_label: string; categories: string[] }
export interface GameClipPage { clips: GameClip[]; total: number; categories: { key: string; label: string; count: number }[]; cursor: number | null }

export interface ScheduledGame {
  key: string;
  id: number | null;
  home_id: number | null;
  home: string;
  away: string;
  season: string;
  status: string;
  start: string | null;
  has_clips: boolean;
}
