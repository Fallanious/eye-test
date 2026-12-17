import type { BrowserPlayer } from '../types';
import { cardColors, TEAM_ALIASES } from '../teamTheme';

export default function PlayerIdentity({ player, heading = false }: {
  player: BrowserPlayer;
  heading?: boolean;
}) {
  const Name = heading ? 'h1' : 'strong';
  const jersey = player.jersey_number?.trim();
  const initials = player.full_name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('');
  const details = [
    TEAM_ALIASES[player.team] || player.team,
    player.position,
    `${player.games} ${player.games === 1 ? 'game' : 'games'}`,
    `${player.clips} ${player.clips === 1 ? 'clip' : 'clips'}`,
  ];
  return <div className="pb-info">
    <span className="team-stack" style={cardColors(player.team)} aria-hidden={jersey ? undefined : true}>
      {jersey && <span className="jersey-label">Jersey number </span>}
      {jersey || initials}
    </span>
    <div className="pb-copy">
      <Name>{player.full_name}</Name>
      <div className="pb-meta">{details.filter(Boolean).join(' · ')}</div>
    </div>
  </div>;
}
