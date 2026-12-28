import type { CSSProperties } from 'react';

// Front to back. Use white in place of black on the outer layer against the dark page.
const NBA_COLORS: Record<string, readonly [string, string, string]> = {
  PHI: ['#006BB6', '#ED174C', '#FFFFFF'],
  BOS: ['#007A33', '#BA9653', '#FFFFFF'],
  NYK: ['#006BB6', '#F58426', '#BEC0C2'],
  BKN: ['#FFFFFF', '#000000', '#707271'],
  TOR: ['#CE1141', '#000000', '#A1A1A4'],
  CHI: ['#CE1141', '#000000', '#FFFFFF'],
  CLE: ['#860038', '#BC945C', '#FFFFFF'],
  DET: ['#C8102E', '#1D42BA', '#BEC0C2'],
  IND: ['#002D62', '#FDBB30', '#BEC0C2'],
  MIL: ['#00471B', '#EEE1C6', '#0077C0'],
  ATL: ['#C8102E', '#FDB927', '#FFFFFF'],
  CHA: ['#1D1160', '#00788C', '#A1A1A4'],
  MIA: ['#98002E', '#F9A01B', '#FFFFFF'],
  ORL: ['#0077C0', '#C4CED4', '#FFFFFF'],
  WAS: ['#002B5C', '#E31837', '#C4CED4'],
  DAL: ['#00538C', '#002B5E', '#B8C4CA'],
  DEN: ['#0E2240', '#FEC524', '#8B2131'],
  GSW: ['#1D428A', '#FFC72C', '#FFFFFF'],
  HOU: ['#CE1141', '#000000', '#C4CED4'],
  LAC: ['#041E42', '#C8102E', '#0072CE'],
  LAL: ['#552583', '#FDB927', '#FFFFFF'],
  MEM: ['#5D76A9', '#12173F', '#F5B112'],
  MIN: ['#236192', '#00843D', '#FFFFFF'],
  NOP: ['#0C2340', '#C8102E', '#85714D'],
  OKC: ['#007AC1', '#EF3B24', '#FDBB30'],
  PHX: ['#1D1160', '#E56020', '#FFFFFF'],
  POR: ['#E03A3E', '#000000', '#FFFFFF'],
  SAC: ['#5A2D81', '#000000', '#63727A'],
  SAS: ['#C4CED4', '#000000', '#FFFFFF'],
  UTA: ['#6C4C9A', '#69B3E7', '#FFFFFF'],
};

export const TEAM_ALIASES: Record<string, string> = { BRK: 'BKN', CHO: 'CHA', PHO: 'PHX' };

// 2026-27 G League parents. Mexico City has no NBA affiliate.
const G_LEAGUE_PARENTS: Record<string, string> = {
  AUS: 'SAS', CCG: 'WAS', CLC: 'CLE', CVL: 'LAL', CPS: 'ATL',
  DEL: 'PHI', GRG: 'DEN', GBO: 'CHA', IWA: 'MIN', LTN: 'NOP',
  LIN: 'BKN', MNE: 'BOS', MHU: 'MEM', MCC: 'DET', NOB: 'IND',
  OKL: 'OKC', OSC: 'ORL', RAP: 'TOR', RGV: 'HOU', RCR: 'POR',
  SLC: 'UTA', SDC: 'LAC', SCW: 'GSW', SXF: 'MIA', STO: 'SAC',
  TEX: 'DAL', VAL: 'PHX', WES: 'NYK', WCB: 'CHI', WIS: 'MIL',
};

const TEAM_NAMES: Record<string, string> = {
  ATL: 'Atlanta Hawks', BOS: 'Boston Celtics', BKN: 'Brooklyn Nets',
  CHA: 'Charlotte Hornets', CHI: 'Chicago Bulls', CLE: 'Cleveland Cavaliers',
  DAL: 'Dallas Mavericks', DEN: 'Denver Nuggets', DET: 'Detroit Pistons',
  GSW: 'Golden State Warriors', HOU: 'Houston Rockets', IND: 'Indiana Pacers',
  LAC: 'LA Clippers', LAL: 'Los Angeles Lakers', MEM: 'Memphis Grizzlies',
  MIA: 'Miami Heat', MIL: 'Milwaukee Bucks', MIN: 'Minnesota Timberwolves',
  NOP: 'New Orleans Pelicans', NYK: 'New York Knicks', OKC: 'Oklahoma City Thunder',
  ORL: 'Orlando Magic', PHI: 'Philadelphia 76ers', PHX: 'Phoenix Suns',
  POR: 'Portland Trail Blazers', SAC: 'Sacramento Kings', SAS: 'San Antonio Spurs',
  TOR: 'Toronto Raptors', UTA: 'Utah Jazz', WAS: 'Washington Wizards',
};

export function teamName(team: string) {
  return TEAM_NAMES[TEAM_ALIASES[team] || team] || team;
}

export function teamColors(team: string): readonly [string, string, string] {
  const code = G_LEAGUE_PARENTS[team] || TEAM_ALIASES[team] || team;
  return NBA_COLORS[code] || ['#242426', '#A68168', '#D8CEC5'];
}

export function cardColors(team: string): CSSProperties {
  const [primary, middle, back] = teamColors(team);
  const whiteJersey = primary === '#FFFFFF';
  const darkInk = whiteJersey || primary === NBA_COLORS.SAS[0] || primary === NBA_COLORS.POR[0];
  return {
    '--card-primary': primary,
    '--card-ink': darkInk ? '#000' : '#fff',
    '--card-middle': middle,
    '--card-back': back,
  } as CSSProperties;
}

