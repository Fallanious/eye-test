import { useEffect, useState } from 'react';
import { fetchClip } from '../api';

type Result = { url: string; src: string } | { url: string; error: string };

export default function ClipVideo({ url, stageClass, videoClass, onClear }: {
  url: string; stageClass: string; videoClass?: string; onClear?: () => void;
}) {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let src: string | undefined;
    // Fetch one cut. Safari can then read byte ranges and seek within the local blob.
    fetchClip(url, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      src = URL.createObjectURL(blob);
      setResult({ url, src });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) {
        setResult({ url, error: err instanceof Error ? err.message : 'Could not load this clip.' });
      }
    });
    return () => {
      controller.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [url]);

  const current = result?.url === url ? result : null;
  const error = current && 'error' in current ? current.error : '';
  return <>
    <div className={stageClass} aria-busy={!current}>
      {current && 'src' in current
        ? <video controls playsInline autoPlay className={videoClass} src={current.src} onError={() => {
          setResult({ url, error: 'This device could not play the video.' });
        }} />
        : <div className="pb-placeholder" role="status">{error ? 'Preview unavailable' : 'Loading play…'}</div>}
    </div>
    {error && <p className="notice" role="alert">{error} Select the play again to retry. {onClear && <button onClick={onClear}>Clear preview</button>}</p>}
  </>;
}
