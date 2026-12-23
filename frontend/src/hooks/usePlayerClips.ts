import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchPlayerClips } from '../api';
import type { PlayerClip } from '../types';

export function usePlayerClips(playerId: number, role: string, clutch: boolean, subtype: string, quarter: string) {
  const [clips, setClips] = useState<PlayerClip[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const busy = useRef(false);

  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    const token = ++generation.current;
    busy.current = false;
    setLoading(true);
    setLoadingMore(false);
    setCursor(null);
    setClips([]);
    setError('');
    fetchPlayerClips(playerId, { role, clutch, subtype, quarter }, controller.signal).then(page => {
      if (token !== generation.current) return;
      setClips(page.clips);
      setCursor(page.cursor);
    }).catch(err => {
      if (token === generation.current) setError(err.message || 'Could not load plays.');
    }).finally(() => {
      if (token === generation.current) setLoading(false);
    });
    return () => { generation.current = token + 1; controller.abort(); };
  }, [playerId, role, clutch, subtype, quarter]);

  const loadMore = useCallback(async () => {
    if (cursor == null || busy.current) return;
    const token = generation.current;
    busy.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchPlayerClips(playerId, { role, clutch, subtype, quarter, cursor }, active.current?.signal);
      if (token !== generation.current) return;
      setClips(previous => [...previous, ...page.clips]);
      setCursor(page.cursor);
    } catch (err) {
      if (token === generation.current) setError(err instanceof Error ? err.message : 'Could not load plays.');
    } finally {
      if (token === generation.current) {
        busy.current = false;
        setLoadingMore(false);
      }
    }
  }, [playerId, role, clutch, subtype, quarter, cursor]);

  return { clips, loading, loadingMore, hasMore: cursor !== null, error, loadMore };
}
