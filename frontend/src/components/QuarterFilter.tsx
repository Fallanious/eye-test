import { quarterFromParams, useBrowseParams } from '../hooks/useBrowseParams';

export default function QuarterFilter() {
  const { params, update } = useBrowseParams();
  return (
    <select className="quarter-filter" aria-label="Quarter" value={quarterFromParams(params)}
      onChange={event => update({ quarter: event.target.value, clip: '', clipRole: '' })}>
      <option value="">All quarters</option>
      {[1, 2, 3, 4].map(q => <option key={q} value={q}>Q{q}</option>)}
      <option value="ot">OT</option>
    </select>
  );
}
