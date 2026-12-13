"""Compare native and pre-encoded MP4 playback on a desktop and phone over Wi-Fi."""
import argparse
import subprocess
import tempfile
from pathlib import Path

from flask import Flask, abort, send_file

PAGE = """<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Clip playback test</title>
<style>body{max-width:42rem;margin:2rem auto;padding:0 1rem;font:18px system-ui}video{width:100%;background:#111}button{padding:.7rem;margin:0 .4rem .6rem 0}</style>
<h1>Clip playback test</h1><p>Select a version to time playback. Use the video controls to seek and replay.</p>
<button data-file="compatible">Prepared H.264</button><button data-file="source">Original codec</button>
<video playsinline controls></video><p role="status">Ready</p>
<script>
const video=document.querySelector('video'), status=document.querySelector('[role=status]');
let start=0, first=null;
for(const button of document.querySelectorAll('button')) button.onclick=()=>{
  start=performance.now();first=null;status.textContent='Loading…';
  video.src='/media/'+button.dataset.file;video.play().catch(e=>{if(e.name!=='AbortError')status.textContent=e.message});
};
video.onplaying=()=>{first??=(performance.now()-start)/1000;status.textContent='Started in '+first.toFixed(2)+' s';};
video.onended=()=>{status.textContent='Played to end. Started in '+first?.toFixed(2)+' s.';};
video.onerror=()=>{status.textContent='Playback failed (media error '+video.error.code+').';};
</script>"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('film', type=Path)
    parser.add_argument('--start', type=float, required=True)
    parser.add_argument('--duration', type=float, default=5)
    parser.add_argument('--host', default='127.0.0.1')
    parser.add_argument('--port', type=int, default=58647)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='eyetest-preview-') as directory:
        folder = Path(directory)
        for name, encoding in (
            ('compatible', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
                            '-crf', '23', '-maxrate', '5M', '-bufsize', '5M', '-c:a', 'aac']),
            ('source', ['-c', 'copy']),
        ):
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', str(args.start),
                            '-i', str(args.film), '-t', str(args.duration), '-map', '0:v:0',
                            '-map', '0:a:0?', *encoding, '-movflags', '+faststart',
                            str(folder / f'{name}.mp4')], check=True)
        app = Flask(__name__, static_folder=None)

        @app.get('/')
        def page():
            return PAGE

        @app.get('/media/<name>')
        def media(name):
            if name not in ('compatible', 'source'):
                abort(404)
            return send_file(folder / f'{name}.mp4', mimetype='video/mp4', conditional=True)

        app.run(host=args.host, port=args.port, debug=False)


if __name__ == '__main__':
    main()
