import { cardColors, teamName } from '../teamTheme';

export default function TeamNameBlock({ team, name }: { team: string; name?: string }) {
  return <span className="team-name-block" style={cardColors(team)}>
    <span>{name || teamName(team)}</span>
  </span>;
}
