'use client';

import React, { useState, useCallback } from 'react';
import Link from 'next/link';
import { Trash2, AlertCircle, RotateCcw, Play } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import { ProgrammeArtwork } from './ProgrammeArtwork';
import type { BrandConfig } from '@/lib/branding';

interface WatchlistItem {
  watchlist_id: string;
  id: string;
  slug: string;
  title: string;
  format: string;
  genre: string;
  tagline: string;
  episode_count: number;
  image_url: string | null;
  palette_key: string;
  alt_text: string;
  is_available: boolean;
  availability_reason: string | null;
}

interface HistoryItem {
  id: string;
  episode_id: string;
  series_slug: string;
  series_title: string;
  season_number: number;
  episode_number: number;
  episode_title: string;
  resume_position_sec: number;
  accumulated_watch_sec: number;
  duration_seconds: number;
  completed: number;
  updated_at: string;
  image_url: string | null;
  palette_key: string;
}

interface My4ClientProps {
  brand: BrandConfig;
  initialProfile: ProfileSummary;
  initialProfiles: ProfileSummary[];
  initialWatchlist: WatchlistItem[];
  initialHistory: HistoryItem[];
}

export function My4Client({
  brand,
  initialProfile,
  initialProfiles,
  initialWatchlist,
  initialHistory,
}: My4ClientProps) {
  const [profile, setProfile] = useState(initialProfile);
  const [profiles] = useState(initialProfiles);
  const [watchlist, setWatchlist] = useState(initialWatchlist);
  const [history, setHistory] = useState(initialHistory);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);

  const reloadMy4 = useCallback(async () => {
    const res = await fetch('/api/my4', { cache: 'no-store' });
    if (!res.ok) return;
    const json = await res.json();
    setProfile(json.profile);
    setWatchlist(json.watchlist ?? []);
    setHistory(json.history ?? []);
  }, []);

  async function removeFromWatchlist(seriesId: string) {
    const prev = watchlist;
    setWatchlist(watchlist.filter((w) => w.id !== seriesId));
    try {
      const res = await fetch('/api/my4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
        body: JSON.stringify({ seriesId, action: 'remove' }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setWatchlist(prev);
      setBusyMessage('Could not remove item. Reverted.');
    }
  }

  async function resetHistory() {
    setBusyMessage('Clearing viewing history...');
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ action: 'reset_history' }),
    });
    if (res.ok) {
      setHistory([]);
      setBusyMessage(`Viewing history reset for ${profile.name}.`);
    } else {
      setBusyMessage('Failed to reset viewing history.');
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header
        brand={brand}
        activeProfile={profile}
        profiles={profiles}
        onProfileSwitched={() => {
          void reloadMy4();
        }}
      />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-10">
        <div className="border-b border-[#414141] pb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-block bg-[#c8ff00] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
              {profile.name.toUpperCase()}&apos;S {brand.myListLabel.toUpperCase()}
            </span>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
              SAVED WATCHLIST &amp; HISTORY
            </h1>
          </div>
          {busyMessage && <p className="text-xs text-[#c8ff00]">{busyMessage}</p>}
        </div>

        {/* Saved Watchlist */}
        <section aria-label="Saved programmes" className="space-y-4">
          <h2 className="font-display text-3xl font-extrabold uppercase text-white">
            Saved Programmes ({watchlist.length})
          </h2>

          {watchlist.length === 0 ? (
            <div className="border border-[#414141] bg-[#151515] p-8 text-center space-y-3">
              <p className="text-sm text-[#bdbdbd]">
                {profile.name} hasn&apos;t added any programmes to {brand.myListLabel} yet.
              </p>
              <Link
                href="/shows"
                className="inline-block bg-[#c8ff00] px-5 py-2 font-display text-sm font-bold uppercase text-black"
              >
                Explore Shows
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {watchlist.map((item) => (
                <div key={item.id} className="border border-[#414141] bg-[#151515] flex flex-col">
                  <Link href={`/programmes/${item.slug}`} className="relative aspect-[16/9] block overflow-hidden">
                    <ProgrammeArtwork
                      imageUrl={item.image_url}
                      paletteKey={item.palette_key}
                      altText={item.alt_text}
                      className={!item.is_available ? 'opacity-50 grayscale' : ''}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                    <div className="absolute bottom-3 left-3.5 right-3.5">
                      <h3 className="font-display text-2xl font-extrabold uppercase text-white">
                        {item.title}
                      </h3>
                    </div>
                  </Link>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#bdbdbd]">
                        {item.genre} · {item.format === 'film' ? 'Feature Film' : `${item.episode_count} episodes`}
                      </p>
                      {!item.is_available && (
                        <div className="mt-2 flex items-start gap-2 border border-amber-400/60 bg-black/50 p-2.5 text-xs text-amber-200">
                          <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                          <span>{item.availability_reason || 'Playback unavailable'}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2a2a2a]">
                      <Link
                        href={`/programmes/${item.slug}`}
                        className="text-xs font-bold uppercase tracking-wider text-[#c8ff00] hover:underline"
                      >
                        Programme Details →
                      </Link>
                      <button
                        type="button"
                        onClick={() => removeFromWatchlist(item.id)}
                        className="inline-flex items-center gap-1.5 border border-[#414141] px-3 py-1.5 text-xs text-[#bdbdbd] hover:border-red-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Viewing History */}
        <section aria-label="Viewing history" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="font-display text-3xl font-extrabold uppercase text-white">
              Viewing History ({history.length})
            </h2>
            {history.length > 0 && (
              <button
                type="button"
                onClick={resetHistory}
                className="inline-flex items-center gap-2 border border-[#414141] bg-[#151515] px-4 py-2 text-xs font-bold uppercase text-white hover:border-[#c8ff00]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reset {profile.name}&apos;s History</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="border border-[#414141] bg-[#151515] p-8 text-center text-sm text-[#bdbdbd]">
              No viewing history recorded for {profile.name}.
            </div>
          ) : (
            <div className="divide-y divide-[#2a2a2a] border border-[#414141] bg-[#151515]">
              {history.map((h) => (
                <div key={h.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4">
                  <div>
                    <div className="text-xs font-bold uppercase text-[#c8ff00]">
                      {h.series_title} · S{h.season_number} E{h.episode_number}
                    </div>
                    <div className="font-display text-xl font-bold uppercase text-white">
                      {h.episode_title}
                    </div>
                    <div className="text-xs text-[#bdbdbd] tabular-nums mt-0.5">
                      Resume position: {h.resume_position_sec}s / {h.duration_seconds}s · Accumulated watch: {h.accumulated_watch_sec}s
                      {h.completed ? ' · Completed' : ''}
                    </div>
                  </div>
                  <Link
                    href={`/watch/${h.episode_id}`}
                    className="inline-flex items-center gap-2 bg-[#c8ff00] px-4 py-2 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600] self-start sm:self-auto"
                  >
                    <Play className="h-3.5 w-3.5 fill-black" />
                    <span>{h.completed ? 'Watch Again' : 'Resume'}</span>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <Footer brand={brand} />
    </div>
  );
}
