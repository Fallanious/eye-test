import type { CSSProperties } from 'react';

function TeamCards({ count, offset = 0 }: { count: number; offset?: number }) {
  return Array.from({ length: count }, (_, index) => (
    <div className="pb-team-tab pb-card" key={index} aria-hidden="true"
      style={{ '--loading-delay': `${(index + offset) % 6 * 0.12}s` } as CSSProperties}>
      <span className="pb-info"><span className="pb-skeleton pb-skeleton-line team-name-placeholder" /></span>
    </div>
  ));
}

export default function TeamPickerPreview({ filters = false }: { filters?: boolean }) {
  if (filters) {
    return <div className="pb-team-tabs" role="status" aria-label="Loading teams">
      <TeamCards count={31} />
    </div>;
  }
  return <div className="tb-team-groups" role="status" aria-label="Loading teams">
    {([['NBA', 30], ['G League', 31]] as const).map(([label, count], group) => (
      <section key={label} className="tb-league">
        <h2 className="tb-league-label">{label}</h2>
        <div className="tb-team-picker"><TeamCards count={count} offset={group * 30} /></div>
      </section>
    ))}
  </div>;
}
