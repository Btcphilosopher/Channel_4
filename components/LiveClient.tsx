'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Hls from 'hls.js';
import { Play, Pause, Radio, RotateCcw, Clock, Activity, Volume2, VolumeX } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import type { BrandConfig } from '@/lib/branding';

interface ScheduleSlot {
  id: string;
  title: string;
  description: string;
  genre: string;
  starts_at_utc: string;
  ends_at_utc: string;
  series_slug: string | null;
}

interface LiveChannel {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  stream_url: string;
  restart_window_minutes: number;
  now: ScheduleSlot | null;
  next: ScheduleSlot | null;
  schedule: ScheduleSlot[];
}

interface LiveClientProps {
  brand: BrandConfig;
  profile: ProfileSummary & { timezone: string };
  profiles: ProfileSummary[];
  channels: LiveChannel[];
}

export function LiveClient({ brand, profile, profiles, channels }: LiveClientProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [activeChannelSlug, setActiveChannelSlug] = useState(channels[0]?.slug ?? 'channel-4-demo');
  const [timezone, setTimezone] = useState(profile.timezone || 'Europe/London');
  const [restartMode, setRestartMode] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [streamHealth, setStreamHealth] = useState('Nominal · 1800 kbps · 4s HLS window');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeChannel = channels.find((c) => c.slug === activeChannelSlug) ?? channels[0];

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeChannel) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setErrorMsg(null);
    setIsPlaying(false);

    const url = restartMode && activeChannel.restart_window_minutes > 0
      ? `${activeChannel.stream_url}?restart=1`
      : activeChannel.stream_url;

    if (Hls.isSupported()) {
      const hls = new Hls({ liveSyncDurationCount: 2, maxBufferLength: 16 });
      hlsRef.current = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(Hls.Events.LEVEL_LOADED, (_evt, data) => {
        setStreamHealth(
          data.details.live
            ? `Live edge active · Seq #${data.details.startSN} · 1800 kbps`
            : `Catch-up DVR buffer (${activeChannel.restart_window_minutes}m window)`
        );
      });
      hls.on(Hls.Events.ERROR, (_evt, err) => {
        if (err.fatal) setErrorMsg(`Live stream error: ${err.details}`);
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [activeChannel, restartMode]);

  function formatLocalTime(isoUtc: string): string {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        timeZoneName: 'short',
      }).format(new Date(isoUtc));
    } catch {
      return isoUtc;
    }
  }

  function togglePlay() {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => setErrorMsg('Click Play to start live audio/video.'));
    } else {
      v.pause();
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={profile} profiles={profiles} />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#414141] pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-[#c8ff00] px-2.5 py-1 font-display text-xs font-extrabold uppercase text-black">
                DEMO BROADCAST
              </span>
              <span className="text-xs text-[#bdbdbd]">
                Continuously generated UTC-aligned HLS live stream
              </span>
            </div>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
              LIVE TV &amp; PROGRAMME GUIDE
            </h1>
          </div>

          <div className="flex items-center gap-2 border border-[#414141] bg-[#151515] px-3 py-2 text-xs">
            <Clock className="h-4 w-4 text-[#c8ff00]" />
            <label htmlFor="tz-select" className="text-[#bdbdbd]">
              Schedule time zone:
            </label>
            <select
              id="tz-select"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="bg-transparent font-semibold text-white focus:outline-none"
            >
              <option value="Europe/London" className="bg-[#151515]">UK (Europe/London · GMT/BST)</option>
              <option value="UTC" className="bg-[#151515]">UTC</option>
              <option value="America/New_York" className="bg-[#151515]">US Eastern (America/New_York)</option>
            </select>
          </div>
        </div>

        {/* Channel Switcher + Live Player */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Channel Directory */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="font-display text-2xl font-extrabold uppercase text-white">Channels</h2>
            {channels.map((ch) => {
              const selected = ch.slug === activeChannel.slug;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setActiveChannelSlug(ch.slug);
                    setRestartMode(false);
                  }}
                  className={`w-full text-left border p-4 transition-colors ${
                    selected
                      ? 'border-[#c8ff00] bg-[#151515]'
                      : 'border-[#2a2a2a] bg-[#050505] hover:border-[#414141]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-2xl font-extrabold uppercase text-white">
                      {ch.name}
                    </span>
                    <span className="bg-[#c8ff00] px-2 py-0.5 font-display text-[11px] font-extrabold uppercase text-black">
                      DEMO BROADCAST
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#bdbdbd]">{ch.tagline}</p>
                  {ch.now && (
                    <p className="mt-2.5 text-sm font-semibold text-white">
                      Now: {ch.now.title}
                    </p>
                  )}
                  {ch.next && (
                    <p className="mt-0.5 text-xs text-[#bdbdbd] tabular-nums">
                      Next ({formatLocalTime(ch.next.starts_at_utc)}): {ch.next.title}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {/* Live Player */}
          <div className="lg:col-span-8 border border-[#414141] bg-[#151515]">
            <div className="relative aspect-video w-full bg-black">
              <video
                ref={videoRef}
                playsInline
                className="h-full w-full object-contain"
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
              />

              <div className="absolute left-3 top-3 flex items-center gap-2 pointer-events-none">
                <span className="inline-flex items-center gap-1.5 bg-[#c8ff00] px-2.5 py-1 font-display text-xs font-extrabold uppercase text-black">
                  <Radio className="h-3.5 w-3.5" />
                  {restartMode ? 'CATCH-UP BUFFER' : 'DEMO BROADCAST · LIVE'}
                </span>
              </div>

              {!isPlaying && (
                <button
                  type="button"
                  onClick={togglePlay}
                  className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 hover:bg-black/35"
                >
                  <span className="flex h-16 w-16 items-center justify-center bg-[#c8ff00] text-black">
                    <Play className="h-8 w-8 fill-black ml-1" />
                  </span>
                  <span className="mt-3 bg-[#050505]/90 border border-[#414141] px-3 py-1 font-display text-sm font-bold uppercase text-white">
                    WATCH {activeChannel.name.toUpperCase()} DEMO BROADCAST
                  </span>
                </button>
              )}
            </div>

            <div className="p-4 border-t border-[#414141] flex flex-wrap items-center justify-between gap-3 bg-[#050505]">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  className="inline-flex items-center gap-1.5 bg-[#c8ff00] px-4 py-2 font-display text-sm font-extrabold uppercase text-black"
                >
                  {isPlaying ? <Pause className="h-4 w-4 fill-black" /> : <Play className="h-4 w-4 fill-black" />}
                  <span>{isPlaying ? 'PAUSE' : 'WATCH LIVE'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!videoRef.current) return;
                    videoRef.current.muted = !videoRef.current.muted;
                    setMuted(videoRef.current.muted);
                  }}
                  className="border border-[#414141] p-2 text-white hover:border-[#c8ff00]"
                  aria-label="Toggle mute"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>

                {activeChannel.restart_window_minutes > 0 ? (
                  <button
                    type="button"
                    onClick={() => setRestartMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 border px-3 py-2 text-xs font-bold uppercase ${
                      restartMode
                        ? 'border-[#c8ff00] bg-[#c8ff00] text-black'
                        : 'border-[#414141] text-white hover:border-[#c8ff00]'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>{restartMode ? 'Return to Live Edge' : 'Restart Programme (DVR)'}</span>
                  </button>
                ) : (
                  <span className="text-xs text-[#bdbdbd] border border-[#2a2a2a] px-3 py-2">
                    Catch-up restart disabled (no recording window)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-[#bdbdbd] font-mono-tabular">
                <Activity className="h-4 w-4 text-[#c8ff00]" />
                <span>{errorMsg || streamHealth}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Electronic Programme Guide (EPG) */}
        <section aria-label="Programme guide" className="space-y-4">
          <div className="inline-block bg-[#c59af2] px-4 py-1.5">
            <h2 className="font-display text-2xl font-extrabold uppercase text-black">
              {activeChannel.name.toUpperCase()} SCHEDULE ({timezone})
            </h2>
          </div>

          <div className="divide-y divide-[#2a2a2a] border border-[#414141] bg-[#151515]">
            {activeChannel.schedule.map((slot) => {
              const isNow = activeChannel.now?.id === slot.id;
              return (
                <div
                  key={slot.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 ${
                    isNow ? 'bg-[#1d1d1d]' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                      {isNow && (
                        <span className="bg-[#c8ff00] px-2 py-0.5 font-display text-[11px] font-extrabold uppercase text-black">
                          ON NOW
                        </span>
                      )}
                      <span className="font-mono-tabular font-semibold text-white">
                        {formatLocalTime(slot.starts_at_utc)} – {formatLocalTime(slot.ends_at_utc)}
                      </span>
                      <span className="text-[#bdbdbd]">· {slot.genre}</span>
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase text-white">{slot.title}</h3>
                    <p className="text-sm text-[#bdbdbd]">{slot.description}</p>
                  </div>
                  {slot.series_slug && (
                    <Link
                      href={`/programmes/${slot.series_slug}`}
                      className="border border-[#414141] px-3.5 py-2 font-display text-sm font-bold uppercase text-white hover:border-[#c8ff00] hover:text-[#c8ff00] shrink-0 self-start sm:self-auto"
                    >
                      On Demand →
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <Footer brand={brand} />
    </div>
  );
}
