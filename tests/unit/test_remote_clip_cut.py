"""A remote game is seeked, then only the window is read. The signed URL stays out of the log."""

import json
import subprocess

import pytest

from generate_clips import CUT_TIMEOUT_S, ENCODE_TIMEOUT_S, PROBE_TIMEOUT_S, extract_clip


def test_remote_cut_seeks_before_reading(monkeypatch, tmp_path):
    calls = []

    def run(cmd, *args, **kwargs):
        calls.append(([str(part) for part in cmd], kwargs.get("timeout")))
        return subprocess.CompletedProcess(cmd, 0, stdout="{}", stderr="")

    monkeypatch.setattr("generate_clips.subprocess.run", run)
    dest = tmp_path / "clip.mp4"
    assert extract_clip("https://example.test/game.mkv?X-Amz-Signature=secret", 22, 27, str(dest), quiet=True)
    ffmpeg, cut_timeout = next(item for item in calls if item[0][0] == "ffmpeg")
    probe_timeout = next(timeout for cmd, timeout in calls if cmd[0] == "ffprobe")
    assert ffmpeg.index("-ss") < ffmpeg.index("-t") < ffmpeg.index("-seekable") < ffmpeg.index("-i")
    assert ffmpeg[ffmpeg.index("-seekable") + 1] == "1"
    assert "-reconnect" in ffmpeg
    assert "ultrafast" in ffmpeg
    assert "libx264" in ffmpeg
    assert ffmpeg[ffmpeg.index("-crf") + 1] == "18"
    assert probe_timeout == PROBE_TIMEOUT_S
    assert cut_timeout == ENCODE_TIMEOUT_S


@pytest.mark.parametrize('video,pixel_format,allow_av1,copy', [
    ('av1', 'yuv420p', True, True),
    ('av1', 'yuv420p', False, False),
    ('h264', 'yuv420p', False, True),
    ('h264', 'yuv420p10le', False, False),
])
def test_mp4_codec_selection(monkeypatch, tmp_path, video, pixel_format, allow_av1, copy):
    calls = []

    def run(cmd, *args, **kwargs):
        calls.append(([str(part) for part in cmd], kwargs.get("timeout")))
        if cmd[0] == "ffprobe":
            body = json.dumps({"streams": [{"codec_type": "video", "codec_name": video, "pix_fmt": pixel_format}]})
            return subprocess.CompletedProcess(cmd, 0, stdout=body, stderr="")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr("generate_clips.subprocess.run", run)
    assert extract_clip("https://example.test/game.mkv?X-Amz-Signature=secret", 877, 882,
                        str(tmp_path / "c.mp4"), quiet=True, allow_av1=allow_av1)
    ffmpeg, timeout = next(item for item in calls if item[0][0] == "ffmpeg")
    if copy:
        assert ffmpeg[ffmpeg.index("-c") + 1] == "copy"
        assert timeout == CUT_TIMEOUT_S
    else:
        assert ffmpeg[ffmpeg.index("-c:v") + 1] == "libx264"
        assert ffmpeg[ffmpeg.index("-pix_fmt") + 1] == "yuv420p"
        assert timeout == ENCODE_TIMEOUT_S


def test_remote_failure_does_not_print_the_signed_url(monkeypatch, tmp_path, capsys):
    def run(cmd, *args, **kwargs):
        if str(cmd[0]).endswith("ffprobe"):
            return subprocess.CompletedProcess(cmd, 0, stdout="{}", stderr="")
        raise subprocess.CalledProcessError(
            1, cmd, stderr=b"open https://example.test/game.mkv?X-Amz-Signature=secret"
        )

    monkeypatch.setattr("generate_clips.subprocess.run", run)
    assert extract_clip("https://example.test/game.mkv?X-Amz-Signature=secret", 22, 27, str(tmp_path / "c.mp4")) is False
    logged = capsys.readouterr().out + capsys.readouterr().err
    assert "secret" not in logged
    assert "X-Amz-Signature" not in logged
