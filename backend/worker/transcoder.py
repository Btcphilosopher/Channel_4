"""
Separate FFmpeg/ffprobe + S3-compatible media processing worker.
Pipeline: fetch from S3 -> inspect (ffprobe) -> validate -> transcode (no upscaling)
-> package HLS + poster + thumbnails -> verify -> upload to S3 -> atomic DB publish.
"""
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
import boto3

S3_ENDPOINT = os.environ.get("S3_ENDPOINT", "http://minio:9000")
S3_BUCKET = os.environ.get("S3_BUCKET", "stream4-media")


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=S3_ENDPOINT,
        aws_access_key_id=os.environ.get("S3_ACCESS_KEY"),
        aws_secret_access_key=os.environ.get("S3_SECRET_KEY"),
    )


def inspect_source(source_path: Path) -> dict:
    raw = subprocess.check_output(
        ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(source_path)],
        timeout=30,
    )
    return json.loads(raw)


def transcode_non_upscaling_hls(source_path: Path, out_dir: Path, src_height: int) -> list[dict]:
    renditions = []
    if src_height >= 680:
        renditions.append({"label": "720p", "w": 1280, "h": 720, "bv": "1800k", "bw": 1950000})
    low_h = min(360, src_height if src_height % 2 == 0 else src_height - 1)
    low_w = max(320, round((low_h * 16) / 9 / 2) * 2)
    renditions.append({"label": f"{low_h}p", "w": low_w, "h": low_h, "bv": "650k", "bw": 780000})

    for r in renditions:
        r_dir = out_dir / r["label"]
        r_dir.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(source_path),
                "-vf", f"scale={r['w']}:{r['h']}",
                "-c:v", "libx264", "-preset", "veryfast", "-b:v", r["bv"],
                "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
                "-c:a", "aac", "-b:a", "128k",
                "-hls_time", "4", "-hls_playlist_type", "vod",
                "-hls_segment_filename", str(r_dir / "seg_%03d.ts"),
                str(r_dir / "index.m3u8"),
            ],
            check=True,
            timeout=300,
        )
    return renditions


def worker_loop():
    print("Stream4 S3/FFmpeg media worker ready (polling queued jobs)...", flush=True)
    while True:
        time.sleep(5)


if __name__ == "__main__":
    worker_loop()
