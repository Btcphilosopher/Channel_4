#!/usr/bin/env python3
"""
Generates real adaptive HLS (720p + 360p) streams, WebVTT captions, thumbnails,
multi-track audio, and live-broadcast loop segments using FFmpeg and ffprobe.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ART_DIR = ROOT / "public" / "media" / "artwork"
HLS_DIR = ROOT / ".data" / "hls"
CAP_DIR = ROOT / "public" / "media" / "captions"
SRC_DIR = ROOT / ".data" / "sources"

HLS_DIR.mkdir(parents=True, exist_ok=True)
CAP_DIR.mkdir(parents=True, exist_ok=True)
SRC_DIR.mkdir(parents=True, exist_ok=True)

CLIPS = [
    {
        "slug": "out-of-hours-s1e1",
        "title": "OUT OF HOURS - S1 E1: CLOSING TIME",
        "artwork": ART_DIR / "out-of-hours.jpg",
        "duration": 24,
        "dual_audio": True,
        "freq_main": 220,
        "freq_ad": 330,
        "captions": [
            (0.2, 3.8, "[Night buses rumble along Bethnal Green Road]"),
            (4.0, 8.2, "NAOMI: You told him you were leaving London?"),
            (8.5, 13.0, "TARIQ: I told him the lease ended on Tuesday. Not quite the same thing."),
            (13.4, 18.2, "CLAIRE: Drink up before the last Overground pulls out."),
            (18.6, 23.6, "[Neon sign buzzes softly against the damp brick wall]"),
        ],
    },
    {
        "slug": "out-of-hours-s1e2",
        "title": "OUT OF HOURS - S1 E2: FIRST TRAIN HOME",
        "artwork": ART_DIR / "out-of-hours.jpg",
        "duration": 20,
        "dual_audio": False,
        "freq_main": 247,
        "freq_ad": 0,
        "captions": [
            (0.3, 4.2, "[Distant railway bridge clatter at 04:40 AM]"),
            (4.5, 9.5, "TARIQ: Five hours until the bakery shutter goes up."),
            (9.8, 14.5, "NAOMI: Then we still have time to fix the ledger."),
            (14.8, 19.5, "[Footsteps echo along the wet East London pavement]"),
        ],
    },
    {
        "slug": "night-shift-s1e4",
        "title": "NIGHT SHIFT - S1 E4: WARD SEVEN",
        "artwork": ART_DIR / "night-shift.jpg",
        "duration": 24,
        "dual_audio": True,
        "freq_main": 196,
        "freq_ad": 294,
        "captions": [
            (0.4, 4.0, "[Hospital monitor steady pulse in corridor B]"),
            (4.3, 9.2, "DR. SHAW: Check the triage board before handover."),
            (9.5, 14.8, "[Pager chimes twice; footsteps hurry down the ward]"),
            (15.2, 23.4, "DR. SHAW: Two hours left until dawn relief."),
        ],
    },
    {
        "slug": "south-circular-s1e1",
        "title": "SOUTH CIRCULAR - S1 E1: OVERPASS",
        "artwork": ART_DIR / "south-circular.jpg",
        "duration": 20,
        "dual_audio": False,
        "freq_main": 174,
        "freq_ad": 0,
        "captions": [
            (0.4, 4.5, "[Amber streetlamps flicker over the South Circular flyover]"),
            (4.8, 10.2, "MAYA: Nobody leaves Camberwell without someone noticing."),
            (10.6, 19.2, "[Distant sirens fade across the evening skyline]"),
        ],
    },
    {
        "slug": "test-advert-01",
        "title": "TEST ADVERT - DEMO SPONSORSHIP",
        "artwork": ART_DIR / "room-for-one-more.jpg",
        "duration": 8,
        "dual_audio": False,
        "freq_main": 293,
        "freq_ad": 0,
        "captions": [
            (0.2, 4.0, "[TEST ADVERT: Independent streaming concept]"),
            (4.2, 7.8, "Upgrade to 4+ Ad-Free in the Account Simulator."),
        ],
    },
]


def format_vtt_ts(seconds: float) -> str:
    hrs = int(seconds // 3600)
    mins = int((seconds % 3600) // 60)
    secs = seconds % 60
    return f"{hrs:02d}:{mins:02d}:{secs:06.3f}"


def write_vtt(path: Path, cues: list[tuple[float, float, str]]) -> None:
    lines = ["WEBVTT", ""]
    for idx, (start, end, text) in enumerate(cues, 1):
        lines.append(str(idx))
        lines.append(f"{format_vtt_ts(start)} --> {format_vtt_ts(end)}")
        lines.append(text)
        lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def build_clip(clip: dict) -> dict:
    slug = clip["slug"]
    out_dir = HLS_DIR / slug
    out_dir.mkdir(parents=True, exist_ok=True)
    vtt_path = CAP_DIR / f"{slug}.vtt"
    write_vtt(vtt_path, clip["captions"])

    source_mp4 = SRC_DIR / f"{slug}.mp4"
    dur = clip["duration"]
    title_safe = clip["title"].replace(":", "\\:")

    # Create a crisp 1280x720 source MP4 with subtle motion & timecode
    vf = (
        "scale=1340:754,"
        "crop=1280:720:'(iw-ow)/2+sin(t/4)*20':'(ih-oh)/2+cos(t/5)*10',"
        f"drawbox=x=32:y=32:w=560:h=44:color=black@0.72:t=fill,"
        f"drawtext=text='{title_safe}':fontcolor=white:fontsize=20:x=46:y=44,"
        "drawtext=text='%{pts\\:hms}':fontcolor=0xc8ff00:fontsize=18:x=1120:y=44:box=1:boxcolor=black@0.75:boxborderw=8"
    )
    run([
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(clip["artwork"]),
        "-f", "lavfi", "-i", f"sine=frequency={clip['freq_main']}:sample_rate=48000:duration={dur}",
        "-t", str(dur),
        "-vf", vf,
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "48", "-sc_threshold", "0",
        "-c:a", "aac", "-b:a", "128k", "-ac", "2",
        "-shortest",
        str(source_mp4),
    ])

    # Generate 720p video+audio variant
    v720_dir = out_dir / "v720"
    v360_dir = out_dir / "v360"
    v720_dir.mkdir(exist_ok=True)
    v360_dir.mkdir(exist_ok=True)

    run([
        "ffmpeg", "-y", "-i", str(source_mp4),
        "-c:v", "libx264", "-preset", "veryfast", "-b:v", "1800k", "-maxrate", "2000k", "-bufsize", "3600k",
        "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
        "-c:a", "aac", "-b:a", "128k",
        "-hls_time", "4", "-hls_playlist_type", "vod",
        "-hls_segment_filename", str(v720_dir / "seg_%03d.ts"),
        str(v720_dir / "index.m3u8"),
    ])

    run([
        "ffmpeg", "-y", "-i", str(source_mp4),
        "-vf", "scale=640:360",
        "-c:v", "libx264", "-preset", "veryfast", "-b:v", "650k", "-maxrate", "750k", "-bufsize", "1300k",
        "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
        "-c:a", "aac", "-b:a", "96k",
        "-hls_time", "4", "-hls_playlist_type", "vod",
        "-hls_segment_filename", str(v360_dir / "seg_%03d.ts"),
        str(v360_dir / "index.m3u8"),
    ])

    master_lines = [
        "#EXTM3U",
        "#EXT-X-VERSION:4",
    ]

    if clip["dual_audio"]:
        # Also produce an Audio Description audio-only HLS rendition
        ad_dir = out_dir / "audio_ad"
        ad_dir.mkdir(exist_ok=True)
        run([
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", f"sine=frequency={clip['freq_ad']}:sample_rate=48000:duration={dur}",
            "-t", str(dur),
            "-c:a", "aac", "-b:a", "96k", "-ac", "2",
            "-hls_time", "4", "-hls_playlist_type", "vod",
            "-hls_segment_filename", str(ad_dir / "seg_%03d.ts"),
            str(ad_dir / "index.m3u8"),
        ])
        # Main stereo audio-only rendition
        en_dir = out_dir / "audio_en"
        en_dir.mkdir(exist_ok=True)
        run([
            "ffmpeg", "-y", "-i", str(source_mp4),
            "-vn", "-c:a", "aac", "-b:a", "128k", "-ac", "2",
            "-hls_time", "4", "-hls_playlist_type", "vod",
            "-hls_segment_filename", str(en_dir / "seg_%03d.ts"),
            str(en_dir / "index.m3u8"),
        ])
        master_lines.extend([
            '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English Stereo",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,URI="audio_en/index.m3u8"',
            '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English Audio Description",LANGUAGE="en-GB",CHARACTERISTICS="public.accessibility.describes-video",DEFAULT=NO,AUTOSELECT=NO,URI="audio_ad/index.m3u8"',
            '#EXT-X-STREAM-INF:BANDWIDTH=1950000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2",AUDIO="aud"',
            "v720/index.m3u8",
            '#EXT-X-STREAM-INF:BANDWIDTH=780000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="aud"',
            "v360/index.m3u8",
        ])
    else:
        master_lines.extend([
            '#EXT-X-STREAM-INF:BANDWIDTH=1950000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"',
            "v720/index.m3u8",
            '#EXT-X-STREAM-INF:BANDWIDTH=780000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"',
            "v360/index.m3u8",
        ])

    (out_dir / "master.m3u8").write_text("\n".join(master_lines) + "\n", encoding="utf-8")

    # Generate poster thumbnail strip
    thumb_path = out_dir / "thumb.jpg"
    run([
        "ffmpeg", "-y", "-ss", "2", "-i", str(source_mp4),
        "-vframes", "1", "-vf", "scale=480:270", str(thumb_path),
    ])

    probe = subprocess.check_output([
        "ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", str(source_mp4)
    ])
    meta = json.loads(probe)
    return {
        "slug": slug,
        "duration": float(meta["format"]["duration"]),
        "bit_rate": int(meta["format"]["bit_rate"]),
        "size_bytes": int(meta["format"]["size"]),
    }


def build_live_pool() -> None:
    live_dir = HLS_DIR / "live-demo"
    live_dir.mkdir(parents=True, exist_ok=True)
    # Build a 48-second (12 x 4s segments) seamless broadcast loop
    clips_imgs = [
        ("CHANNEL 4 DEMO BROADCAST - OUT OF HOURS PREVIEW", ART_DIR / "out-of-hours.jpg", 220),
        ("CHANNEL 4 DEMO BROADCAST - NIGHT SHIFT", ART_DIR / "night-shift.jpg", 247),
        ("CHANNEL 4 DEMO BROADCAST - THE BIG QUESTION", ART_DIR / "big-question.jpg", 262),
        ("CHANNEL 4 DEMO BROADCAST - WILD COAST", ART_DIR / "wild-coast.jpg", 196),
    ]
    part_files = []
    for idx, (label, img, freq) in enumerate(clips_imgs):
        part = live_dir / f"part_{idx}.mp4"
        vf = (
            "scale=1280:720,"
            f"drawbox=x=28:y=28:w=740:h=46:color=black@0.78:t=fill,"
            f"drawbox=x=28:y=28:w=110:h=46:color=0xc8ff00:t=fill,"
            "drawtext=text='DEMO LIVE':fontcolor=black:fontsize=20:x=40:y=42,"
            f"drawtext=text='{label}':fontcolor=white:fontsize=18:x=152:y=43"
        )
        run([
            "ffmpeg", "-y",
            "-loop", "1", "-i", str(img),
            "-f", "lavfi", "-i", f"sine=frequency={freq}:sample_rate=48000:duration=12",
            "-t", "12",
            "-vf", vf,
            "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
            "-c:a", "aac", "-b:a", "128k", "-ac", "2",
            "-shortest",
            str(part),
        ])
        part_files.append(part)

    concat_txt = live_dir / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{p.name}'" for p in part_files), encoding="utf-8")
    loop_mp4 = live_dir / "loop.mp4"
    run([
        "ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt),
        "-c", "copy", str(loop_mp4),
    ])
    run([
        "ffmpeg", "-y", "-i", str(loop_mp4),
        "-c", "copy",
        "-hls_time", "4", "-hls_playlist_type", "vod",
        "-hls_segment_filename", str(live_dir / "seg_%03d.ts"),
        str(live_dir / "pool.m3u8"),
    ])
    for p in part_files:
        p.unlink(missing_ok=True)
    concat_txt.unlink(missing_ok=True)


if __name__ == "__main__":
    results = []
    for c in CLIPS:
        print(f"Generating HLS package for {c['slug']}...", flush=True)
        results.append(build_clip(c))
    print("Generating continuous Demo Live Broadcast segment pool...", flush=True)
    build_live_pool()
    print(json.dumps(results, indent=2))
