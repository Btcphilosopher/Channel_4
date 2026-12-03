'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import Hls from 'hls.js';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Captions,
  RotateCcw,
  SkipForward,
  AlertTriangle,
  WifiOff,
  SlidersHorizontal,
  ArrowLeft,
  Headphones,
} from 'lucide-react';

interface CaptionTrack {
  id: string;
  language: string;
  label: string;
  vtt_path: string;
}

interface AudioTrackMeta {
  id: string;
  language: string;
  label: string;
  is_audio_description: number;
  is_default: number;
}

interface PlaybackData {
  playbackSessionId: string;
  manifestUrl: string;
  adManifestUrl: string | null;
  adLabel: string | null;
  episode: {
    id: string;
    seriesId: string;
    seriesSlug: string;
    seriesTitle: string;
    seasonNumber: number;
    episodeNumber: number;
    title: string;
    synopsis: string;
    durationSeconds: number;
    displayDurationMinutes: number;
    contentGuidance: string | null;
    introStartSec: number | null;
    introEndSec: number | null;
    imageUrl: string | null;
  };
  captions: CaptionTrack[];
  audioTracks: AudioTrackMeta[];
  resumePositionSec: number;
  nextEpisode: { id: string; episode_number: number; title: string } | null;
  captionsDefault: boolean;
}

export function HlsVideoPlayer({ episodeId }: { episodeId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const seqRef = useRef(0);
  const lastSavedTimeRef = useRef(0);
  const mountStartRef = useRef(0);
  const startupRecordedRef = useRef(false);

  const [data, setData] = useState<PlaybackData | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<{ code: string; message: string } | null>(null);

  // Ad pre-roll state
  const [playingAd, setPlayingAd] = useState(false);
  const [adElapsed, setAdElapsed] = useState(0);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [activeCueText, setActiveCueText] = useState<string>('');
  const [playbackRate, setPlaybackRate] = useState(1);

  // HLS levels & audio tracks
  const [levels, setLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [currentLevel, setCurrentLevel] = useState<number>(-1); // -1 = Auto
  const [hlsAudioTracks, setHlsAudioTracks] = useState<Array<{ index: number; name: string }>>([]);
  const [currentAudioTrack, setCurrentAudioTrack] = useState<number>(0);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Saved status indicator
  const [progressStatus, setProgressStatus] = useState<string>('');

  const sendTelemetry = useCallback(
    async (payload: { eventType: string; startupMs?: number; bufferingMs?: number; errorCode?: string }) => {
      try {
        await fetch('/api/telemetry', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ episodeId, ...payload }),
        });
      } catch {
        // Best-effort telemetry
      }
    },
    [episodeId]
  );

  const sendProgress = useCallback(
    async (posSec: number, deltaSec: number, restart = false) => {
      if (!data || playingAd) return;
      seqRef.current += 1;
      try {
        const res = await fetch('/api/playback/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
          body: JSON.stringify({
            episodeId: data.episode.id,
            playbackSessionId: data.playbackSessionId,
            sequenceNo: seqRef.current,
            positionSec: Math.round(posSec),
            deltaWatchSec: Math.round(deltaSec),
            restart,
          }),
        });
        if (res.ok) {
          setProgressStatus(`Saved ${Math.round(posSec)}s`);
        }
      } catch {
        // Ignored; next sequence update catches up
      }
    },
    [data, playingAd]
  );

  // 1. Authorise playback session on server
  useEffect(() => {
    let active = true;
    async function authorise() {
      setLoading(true);
      setAccessError(null);
      try {
        const res = await fetch('/api/playback/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
          body: JSON.stringify({ episodeId, territory: 'GB' }),
        });
        const json = await res.json();
        if (!active) return;
        if (!res.ok || !json.allowed) {
          setAccessError({ code: json.code || 'ACCESS_DENIED', message: json.error || 'Playback unavailable.' });
          setLoading(false);
          return;
        }
        setData(json);
        setCaptionsOn(Boolean(json.captionsDefault));
        setPlayingAd(Boolean(json.adManifestUrl));
        setLoading(false);
      } catch {
        if (!active) return;
        setAccessError({ code: 'NETWORK_ERROR', message: 'Could not reach playback authorisation server.' });
        setLoading(false);
      }
    }
    void authorise();
    return () => {
      active = false;
    };
  }, [episodeId]);

  // 2. Attach HLS source (either pre-roll test advert or main feature)
  const loadHlsSource = useCallback(
    (manifestUrl: string, resumeAtSec: number) => {
      const video = videoRef.current;
      if (!video) return;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      setStreamError(null);
      setIsBuffering(true);
      mountStartRef.current = Date.now();
      startupRecordedRef.current = false;

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          startPosition: resumeAtSec > 0 ? resumeAtSec : -1,
        });
        hlsRef.current = hls;
        hls.loadSource(manifestUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, (_evt, parsed) => {
          setIsBuffering(false);
          const lvlList = parsed.levels.map((l, idx) => ({
            index: idx,
            label: l.height ? `${l.height}p` : `Level ${idx + 1}`,
          }));
          setLevels(lvlList);
          setCurrentLevel(-1);

          if (hls.audioTracks && hls.audioTracks.length > 0) {
            setHlsAudioTracks(
              hls.audioTracks.map((t, idx) => ({
                index: idx,
                name: t.name || t.lang || `Audio ${idx + 1}`,
              }))
            );
            setCurrentAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : 0);
          }
        });

        hls.on(Hls.Events.ERROR, (_evt, errData) => {
          if (errData.fatal) {
            setIsBuffering(false);
            setStreamError(`Stream error (${errData.details}). Check connection and retry.`);
            void sendTelemetry({ eventType: 'playback_error', errorCode: errData.details });
          }
        });
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = manifestUrl;
        if (resumeAtSec > 0) {
          video.addEventListener(
            'loadedmetadata',
            () => {
              video.currentTime = resumeAtSec;
              setIsBuffering(false);
            },
            { once: true }
          );
        }
      } else {
        setStreamError('HLS playback is not supported in this browser.');
      }
    },
    [sendTelemetry]
  );

  useEffect(() => {
    if (!data) return;
    if (playingAd && data.adManifestUrl) {
      loadHlsSource(data.adManifestUrl, 0);
      void fetch('/api/ads/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adId: 'test-advert-01', episodeId: data.episode.id, eventType: 'start' }),
      });
    } else {
      loadHlsSource(data.manifestUrl, data.resumePositionSec);
    }
    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [data, playingAd, loadHlsSource]);

  // 3. Sync WebVTT caption track visibility & active cue text
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks || video.textTracks.length === 0) return;
    const track = video.textTracks[0];
    track.mode = captionsOn && !playingAd ? 'hidden' : 'disabled';

    const onCueChange = () => {
      if (!captionsOn || playingAd) {
        setActiveCueText('');
        return;
      }
      const cues = track.activeCues;
      if (cues && cues.length > 0) {
        const texts: string[] = [];
        for (let i = 0; i < cues.length; i++) {
          const cue = cues[i] as VTTCue;
          if (cue.text) texts.push(cue.text);
        }
        setActiveCueText(texts.join(' '));
      } else {
        setActiveCueText('');
      }
    };
    track.addEventListener('cuechange', onCueChange);
    return () => track.removeEventListener('cuechange', onCueChange);
  }, [captionsOn, playingAd, data]);

  // 4. Periodic progress heartbeat (every 4s while playing main feature)
  useEffect(() => {
    if (!isPlaying || playingAd || !data) return;
    const timer = setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      const delta = Math.max(0, Math.min(6, video.currentTime - lastSavedTimeRef.current));
      lastSavedTimeRef.current = video.currentTime;
      void sendProgress(video.currentTime, delta);
    }, 4000);
    return () => clearInterval(timer);
  }, [isPlaying, playingAd, data, sendProgress]);

  const finishAdAndStartFeature = useCallback(
    (skipped: boolean) => {
      if (!data) return;
      void fetch('/api/ads/impression', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adId: 'test-advert-01',
          episodeId: data.episode.id,
          eventType: skipped ? 'skip' : 'complete',
        }),
      });
      setPlayingAd(false);
      setIsPlaying(false);
      setCurrentTime(0);
    },
    [data]
  );

  // Player controls
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => {
        setStreamError('Browser blocked playback; click Play to start.');
      });
    } else {
      video.pause();
    }
  }, []);

  const seekTo = useCallback(
    (targetSec: number) => {
      const video = videoRef.current;
      if (!video || playingAd) return;
      const clamped = Math.max(0, Math.min(duration || 24, targetSec));
      video.currentTime = clamped;
      setCurrentTime(clamped);
      lastSavedTimeRef.current = clamped;
      void sendProgress(clamped, 0);
    },
    [duration, playingAd, sendProgress]
  );

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      void el.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      void document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(currentTime + 5);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(currentTime - 5);
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCaptionsOn((v) => !v);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, seekTo, currentTime, toggleMute, toggleFullscreen]);

  function selectQuality(levelIdx: number) {
    if (!hlsRef.current) return;
    hlsRef.current.currentLevel = levelIdx;
    setCurrentLevel(levelIdx);
  }

  function selectAudioTrack(idx: number) {
    if (!hlsRef.current) return;
    hlsRef.current.audioTrack = idx;
    setCurrentAudioTrack(idx);
  }

  function changePlaybackRate(rate: number) {
    if (!videoRef.current || playingAd) return;
    videoRef.current.playbackRate = rate;
    setPlaybackRate(rate);
  }

  function simulateInterruption() {
    if (hlsRef.current) {
      hlsRef.current.stopLoad();
    }
    videoRef.current?.pause();
    setStreamError('Simulated stream interruption: segment request aborted.');
    void sendTelemetry({ eventType: 'simulated_interruption', errorCode: 'SIMULATED_NETWORK_LOSS' });
  }

  function retryStream() {
    if (!data) return;
    const url = playingAd && data.adManifestUrl ? data.adManifestUrl : data.manifestUrl;
    loadHlsSource(url, playingAd ? 0 : currentTime || data.resumePositionSec);
  }

  function formatTime(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${rem.toString().padStart(2, '0')}`;
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12">
        <div className="aspect-video w-full bg-[#151515] border border-[#414141] flex items-center justify-center">
          <p className="font-display text-xl uppercase tracking-wider text-[#bdbdbd]">
            Authorising playback session...
          </p>
        </div>
      </div>
    );
  }

  if (accessError) {
    return (
      <div className="mx-auto max-w-[900px] px-4 py-16">
        <div className="border border-[#414141] bg-[#151515] p-8 space-y-5">
          <div className="inline-block bg-[#c8ff00] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
            {accessError.code}
          </div>
          <h1 className="font-display text-4xl font-extrabold uppercase text-white">
            Playback unavailable
          </h1>
          <p className="text-base text-[#bdbdbd] max-w-xl">{accessError.message}</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/shows"
              className="bg-[#c8ff00] px-5 py-2.5 font-display text-base font-bold uppercase text-black hover:bg-[#b2e600]"
            >
              Browse Shows
            </Link>
            <Link
              href="/account"
              className="border border-white px-5 py-2.5 font-display text-base font-bold uppercase text-white hover:border-[#c8ff00]"
            >
              Account &amp; 4+ Simulator
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const ep = data.episode;
  const showSkipIntro =
    !playingAd &&
    ep.introStartSec !== null &&
    ep.introEndSec !== null &&
    currentTime >= ep.introStartSec &&
    currentTime <= ep.introEndSec;

  const nearEnd = !playingAd && duration > 0 && duration - currentTime <= 5;

  return (
    <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={`/programmes/${ep.seriesSlug}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#bdbdbd] hover:text-[#c8ff00]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to {ep.seriesTitle}</span>
        </Link>

        <div className="flex items-center gap-3 text-xs text-[#bdbdbd] tabular-nums">
          <span>
            S{ep.seasonNumber} E{ep.episodeNumber} · {ep.title}
          </span>
          {progressStatus && (
            <>
              <span>·</span>
              <span className="text-[#c8ff00]">{progressStatus}</span>
            </>
          )}
        </div>
      </div>

      {/* Video Player Container */}
      <div
        ref={containerRef}
        className="relative bg-black border border-[#414141] overflow-hidden select-none"
      >
        <div className="relative aspect-video w-full bg-black">
          <video
            ref={videoRef}
            playsInline
            preload="metadata"
            crossOrigin="anonymous"
            className="h-full w-full object-contain"
            onPlay={() => {
              setIsPlaying(true);
              if (!startupRecordedRef.current) {
                startupRecordedRef.current = true;
                void sendTelemetry({
                  eventType: 'playback_started',
                  startupMs: Date.now() - mountStartRef.current,
                });
              }
            }}
            onPause={() => {
              setIsPlaying(false);
              if (!playingAd && videoRef.current) {
                void sendProgress(videoRef.current.currentTime, 0);
              }
            }}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => setIsBuffering(false)}
            onTimeUpdate={() => {
              const v = videoRef.current;
              if (!v) return;
              setCurrentTime(v.currentTime);
              if (playingAd) setAdElapsed(v.currentTime);
              if (v.buffered.length > 0) {
                setBufferedEnd(v.buffered.end(v.buffered.length - 1));
              }
            }}
            onLoadedMetadata={() => {
              if (videoRef.current) setDuration(videoRef.current.duration || ep.durationSeconds);
            }}
            onEnded={() => {
              setIsPlaying(false);
              if (playingAd) {
                finishAdAndStartFeature(false);
              } else if (videoRef.current) {
                void sendProgress(duration || ep.durationSeconds, 2);
              }
            }}
          >
            {!playingAd &&
              data.captions.map((c) => (
                <track
                  key={c.id}
                  kind="subtitles"
                  src={c.vtt_path}
                  srcLang={c.language}
                  label={c.label}
                  default={captionsOn}
                />
              ))}
          </video>

          {/* Test Advert Banner */}
          {playingAd && (
            <div className="absolute left-4 top-4 right-4 flex items-center justify-between gap-4 pointer-events-none">
              <span className="bg-[#c59af2] px-3 py-1 font-display text-xs font-extrabold uppercase tracking-wider text-black pointer-events-auto">
                {data.adLabel || 'TEST ADVERT · Demonstration'}
              </span>
              <button
                type="button"
                onClick={() => finishAdAndStartFeature(true)}
                className="pointer-events-auto bg-[#050505]/90 border border-[#c8ff00] px-3.5 py-1.5 font-display text-xs font-extrabold uppercase tracking-wider text-[#c8ff00] hover:bg-[#c8ff00] hover:text-black"
              >
                {adElapsed >= 3 ? 'SKIP TEST ADVERT ▶' : `SKIP IN ${Math.max(1, Math.ceil(3 - adElapsed))}S`}
              </button>
            </div>
          )}

          {/* Custom high-contrast WebVTT caption renderer */}
          {captionsOn && activeCueText && !playingAd && (
            <div className="absolute bottom-20 inset-x-4 flex justify-center pointer-events-none">
              <div className="bg-black/85 border border-[#414141] px-4 py-1.5 text-center text-sm sm:text-base font-medium text-white max-w-2xl">
                {activeCueText}
              </div>
            </div>
          )}

          {/* Skip Intro button — ONLY when real intro timing markers exist */}
          {showSkipIntro && (
            <button
              type="button"
              onClick={() => seekTo(ep.introEndSec!)}
              className="absolute bottom-20 right-4 bg-[#c8ff00] px-4 py-2 font-display text-sm font-extrabold uppercase tracking-wider text-black hover:bg-[#b2e600] shadow-lg"
            >
              SKIP INTRO ▶
            </button>
          )}

          {/* Next Episode prompt */}
          {nearEnd && data.nextEpisode && (
            <Link
              href={`/watch/${data.nextEpisode.id}`}
              className="absolute bottom-20 right-4 inline-flex items-center gap-2 bg-[#c8ff00] px-4 py-2.5 font-display text-sm font-extrabold uppercase tracking-wider text-black hover:bg-[#b2e600]"
            >
              <span>NEXT: E{data.nextEpisode.episode_number} · {data.nextEpisode.title}</span>
              <SkipForward className="h-4 w-4" />
            </Link>
          )}

          {/* Center click-to-play gate (ensures zero audible autoplay) */}
          {!isPlaying && !isBuffering && !streamError && (
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playingAd ? 'Play test advert then episode' : 'Play episode'}
              className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 hover:bg-black/35 transition-colors"
            >
              <span className="flex h-16 w-16 items-center justify-center bg-[#c8ff00] text-black">
                <Play className="h-8 w-8 fill-black ml-1" />
              </span>
              <span className="mt-3 bg-[#050505]/90 border border-[#414141] px-3 py-1 font-display text-sm font-bold uppercase tracking-wider text-white">
                {playingAd
                  ? 'PLAY TEST ADVERT & EPISODE'
                  : currentTime > 1 || data.resumePositionSec > 1
                    ? `RESUME FROM ${formatTime(currentTime || data.resumePositionSec)}`
                    : 'PLAY EPISODE'}
              </span>
            </button>
          )}

          {/* Buffering overlay */}
          {isBuffering && !streamError && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
              <div className="border border-[#c8ff00] bg-[#050505] px-4 py-2 font-display text-sm uppercase tracking-wider text-[#c8ff00]">
                Buffering HLS stream...
              </div>
            </div>
          )}

          {/* Stream Error & Retry Overlay */}
          {streamError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
              <AlertTriangle className="h-8 w-8 text-[#c8ff00] mb-2" />
              <p className="text-sm font-medium text-white max-w-md">{streamError}</p>
              <button
                type="button"
                onClick={retryStream}
                className="mt-4 bg-[#c8ff00] px-5 py-2 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
              >
                Retry Stream
              </button>
            </div>
          )}
        </div>

        {/* Accessible Control Bar */}
        <div className="border-t border-[#414141] bg-[#050505] px-4 py-3 space-y-2.5">
          {/* Seek Bar */}
          <div className="flex items-center gap-3">
            <span className="font-mono-tabular text-xs text-white w-11 text-right">
              {formatTime(currentTime)}
            </span>
            <div className="relative flex-1 h-4 flex items-center">
              <div className="h-1.5 w-full bg-[#232323] overflow-hidden">
                <div
                  className="h-full bg-[#414141]"
                  style={{ width: `${duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0}%` }}
                />
              </div>
              <input
                type="range"
                min={0}
                max={duration || ep.durationSeconds}
                step={0.5}
                value={currentTime}
                disabled={playingAd}
                aria-label="Seek position"
                onChange={(e) => seekTo(Number(e.target.value))}
                className="absolute inset-0 w-full cursor-pointer accent-[#c8ff00] opacity-90"
              />
            </div>
            <span className="font-mono-tabular text-xs text-[#bdbdbd] w-11">
              {formatTime(duration || ep.durationSeconds)}
            </span>
          </div>

          {/* Buttons Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex items-center gap-1.5 bg-[#c8ff00] px-3.5 py-2 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="h-4 w-4 fill-black" /> : <Play className="h-4 w-4 fill-black" />}
                <span>{isPlaying ? 'PAUSE' : 'PLAY'}</span>
              </button>

              {!playingAd && (
                <button
                  type="button"
                  onClick={() => {
                    if (videoRef.current) videoRef.current.currentTime = 0;
                    setCurrentTime(0);
                    lastSavedTimeRef.current = 0;
                    void sendProgress(0, 0, true);
                  }}
                  className="inline-flex items-center gap-1.5 border border-[#414141] px-3 py-2 text-xs font-semibold text-white hover:border-[#c8ff00]"
                  aria-label="Restart episode"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Restart</span>
                </button>
              )}

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="border border-[#414141] p-2 text-white hover:border-[#c8ff00]"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    if (videoRef.current) {
                      videoRef.current.volume = v;
                      videoRef.current.muted = v === 0;
                    }
                    setMuted(v === 0);
                  }}
                  className="w-20 accent-[#c8ff00]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!playingAd && data.captions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCaptionsOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-bold uppercase ${
                    captionsOn
                      ? 'border-[#c8ff00] bg-[#c8ff00] text-black'
                      : 'border-[#414141] text-white hover:border-[#c8ff00]'
                  }`}
                  aria-pressed={captionsOn}
                >
                  <Captions className="h-4 w-4" />
                  <span>Captions</span>
                </button>
              )}

              {!playingAd && hlsAudioTracks.length > 1 && (
                <div className="inline-flex items-center gap-1 border border-[#414141] bg-[#151515] px-2 py-1">
                  <Headphones className="h-3.5 w-3.5 text-[#c59af2]" />
                  <select
                    aria-label="Audio track"
                    value={currentAudioTrack}
                    onChange={(e) => selectAudioTrack(Number(e.target.value))}
                    className="bg-transparent text-xs text-white focus:outline-none"
                  >
                    {hlsAudioTracks.map((t) => (
                      <option key={t.index} value={t.index} className="bg-[#151515]">
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 border border-[#414141] px-3 py-2 text-xs font-semibold text-white hover:border-[#c8ff00]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Quality &amp; Speed</span>
              </button>

              <button
                type="button"
                onClick={simulateInterruption}
                className="inline-flex items-center gap-1.5 border border-[#414141] px-3 py-2 text-xs text-[#bdbdbd] hover:border-amber-400 hover:text-amber-300"
                title="Simulate network interruption to verify recovery"
              >
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Test Interruption</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="border border-[#414141] p-2 text-white hover:border-[#c8ff00]"
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              >
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Quality & Speed drawer */}
          {settingsOpen && (
            <div className="border-t border-[#2a2a2a] pt-3 flex flex-wrap items-center gap-6 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-[#bdbdbd] uppercase font-bold">Rendition:</span>
                <button
                  type="button"
                  onClick={() => selectQuality(-1)}
                  className={`px-2.5 py-1 border ${
                    currentLevel === -1 ? 'border-[#c8ff00] bg-[#c8ff00] text-black font-bold' : 'border-[#414141] text-white'
                  }`}
                >
                  Auto
                </button>
                {levels.map((l) => (
                  <button
                    key={l.index}
                    type="button"
                    onClick={() => selectQuality(l.index)}
                    className={`px-2.5 py-1 border ${
                      currentLevel === l.index
                        ? 'border-[#c8ff00] bg-[#c8ff00] text-black font-bold'
                        : 'border-[#414141] text-white'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              {!playingAd && (
                <div className="flex items-center gap-2">
                  <span className="text-[#bdbdbd] uppercase font-bold">Speed:</span>
                  {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => changePlaybackRate(r)}
                      className={`px-2.5 py-1 border tabular-nums ${
                        playbackRate === r
                          ? 'border-[#c8ff00] bg-[#c8ff00] text-black font-bold'
                          : 'border-[#414141] text-white'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Episode Info & Next Episode */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 border border-[#414141] bg-[#151515] p-6">
        <div className="lg:col-span-2 space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#c8ff00]">
            {ep.seriesTitle} · S{ep.seasonNumber} E{ep.episodeNumber}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold uppercase text-white">
            {ep.title}
          </h1>
          <p className="text-sm text-[#bdbdbd] leading-relaxed">{ep.synopsis}</p>
          {ep.contentGuidance && (
            <p className="text-xs text-[#bdbdbd] pt-1">
              <span className="font-semibold text-white">Content guidance:</span> {ep.contentGuidance}
            </p>
          )}
        </div>

        <div className="border-t lg:border-t-0 lg:border-l border-[#414141] pt-4 lg:pt-0 lg:pl-6 flex flex-col justify-between gap-4">
          <div className="space-y-1.5 text-xs text-[#bdbdbd]">
            <p><span className="text-white font-semibold">Keyboard shortcuts:</span> Space/K Play, ←/→ Seek 5s, C Captions, M Mute, F Fullscreen</p>
            <p><span className="text-white font-semibold">Stream duration:</span> {ep.durationSeconds}s demo clip ({ep.displayDurationMinutes} min programme)</p>
          </div>
          {data.nextEpisode && (
            <Link
              href={`/watch/${data.nextEpisode.id}`}
              className="inline-flex items-center justify-between border border-[#c8ff00] bg-[#050505] px-4 py-3 text-sm font-bold text-[#c8ff00] hover:bg-[#c8ff00] hover:text-black transition-colors"
            >
              <span>Next: E{data.nextEpisode.episode_number} · {data.nextEpisode.title}</span>
              <SkipForward className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
