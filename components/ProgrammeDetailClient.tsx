'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Play, Plus, Check, Lock, AlertCircle, Captions, Headphones } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import { ProgrammeArtwork } from './ProgrammeArtwork';
import { ProgrammeCard } from './ProgrammeCard';
import type { BrandConfig } from '@/lib/branding';
import type { ProgrammeSummary } from '@/lib/catalogue';

interface EpisodeItem {
  id: string;
  season_number: number;
  episode_number: number;
  title: string;
  synopsis: string;
  duration_seconds: number;
  display_duration_minutes: number;
  status: string;
  resume_position_sec: number;
  completed: boolean;
  renditions: Array<{ id: string; label: string; width: number; height: number }>;
  captions: Array<{ id: string; label: string; language: string }>;
  audioTracks: Array<{ id: string; label: string; is_audio_description: number }>;
}

interface ProgrammeDetailProps {
  brand: BrandConfig;
  profile: ProfileSummary;
  profiles: ProfileSummary[];
  userTier: string;
  programme: {
    id: string;
    slug: string;
    title: string;
    format: 'series' | 'film';
    genre: string;
    kicker: string | null;
    tagline: string;
    synopsis: string;
    content_guidance: string | null;
    guidance_age: number;
    editorial_collection: string | null;
    published_version: number;
    required_tier: 'free' | 'plus';
    image_url: string | null;
    palette_key: string;
    alt_text: string;
    available_until: string | null;
    territory: string;
    is_available: boolean;
    availability_reason: string | null;
    in_my4: boolean;
  };
  seasons: Array<{ id: string; season_number: number; title: string }>;
  episodes: EpisodeItem[];
  related: ProgrammeSummary[];
}

export function ProgrammeDetailClient({
  brand,
  profile,
  profiles,
  userTier,
  programme: initialProg,
  seasons,
  episodes,
  related,
}: ProgrammeDetailProps) {
  const [prog, setProg] = useState(initialProg);
  const [selectedSeason, setSelectedSeason] = useState<number>(seasons[0]?.season_number ?? 1);
  const [my4Busy, setMy4Busy] = useState(false);

  const visibleEpisodes =
    seasons.length > 0 ? episodes.filter((e) => e.season_number === selectedSeason) : episodes;

  // Primary Watch or Resume target
  const resumeEp =
    episodes.find((e) => e.status === 'published' && e.resume_position_sec > 0 && !e.completed) ??
    episodes.find((e) => e.status === 'published') ??
    episodes[0];

  const isTierBlocked = prog.required_tier === 'plus' && userTier !== 'plus';
  const isGuidanceBlocked = prog.guidance_age > profile.maturity_limit;
  const canPlay = prog.is_available && Boolean(resumeEp && resumeEp.status === 'published') && !isTierBlocked && !isGuidanceBlocked;

  async function toggleMy4() {
    if (my4Busy) return;
    const prev = prog.in_my4;
    setProg({ ...prog, in_my4: !prev });
    setMy4Busy(true);
    try {
      const res = await fetch('/api/my4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
        body: JSON.stringify({ seriesId: prog.id, action: prev ? 'remove' : 'add' }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setProg({ ...prog, in_my4: prev });
    } finally {
      setMy4Busy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={profile} profiles={profiles} />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-6 space-y-10">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch border border-[#414141] bg-[#151515]">
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between lg:border-r-[4px] lg:border-[#c8ff00]">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider">
                {prog.kicker && (
                  <span className="bg-[#c8ff00] px-2.5 py-1 font-display text-sm text-black">
                    {prog.kicker}
                  </span>
                )}
                <span className="text-[#bdbdbd]">
                  {prog.genre} · {prog.format === 'film' ? 'Feature Film' : `${episodes.length} episodes`} · v{prog.published_version}
                </span>
              </div>

              <h1 className="mt-4 font-display text-5xl sm:text-6xl font-extrabold uppercase leading-[0.88] tracking-tight text-white">
                {prog.title}
              </h1>

              <p className="mt-3 text-base font-medium text-white">{prog.tagline}</p>
              <p className="mt-3 text-sm leading-relaxed text-[#bdbdbd]">{prog.synopsis}</p>

              {prog.content_guidance && (
                <div className="mt-4 border-t border-[#2a2a2a] pt-3 text-xs text-[#bdbdbd]">
                  <span className="font-bold text-white uppercase">Content guidance: </span>
                  {prog.content_guidance} {prog.guidance_age > 0 ? `(${prog.guidance_age}+)` : ''}
                </div>
              )}
            </div>

            <div className="mt-6 space-y-3">
              {!prog.is_available && (
                <div className="flex items-start gap-2.5 border border-amber-400/60 bg-black/60 p-3 text-xs text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>{prog.availability_reason || 'Currently unavailable for playback.'}</span>
                </div>
              )}
              {isTierBlocked && (
                <div className="flex items-start gap-2.5 border border-[#c59af2] bg-black/60 p-3 text-xs text-[#c59af2]">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>Requires 4+ Ad-Free &amp; Early Access in the Account Simulator.</span>
                </div>
              )}
              {isGuidanceBlocked && (
                <div className="flex items-start gap-2.5 border border-red-400/60 bg-black/60 p-3 text-xs text-red-200">
                  <Lock className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                  <span>Blocked by {profile.name}&apos;s {profile.maturity_limit}+ guidance limit.</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {canPlay && resumeEp ? (
                  <Link
                    href={`/watch/${resumeEp.id}`}
                    className="inline-flex items-center gap-2 bg-[#c8ff00] hover:bg-[#b2e600] px-5 py-3 font-display text-base font-extrabold uppercase tracking-wider text-black"
                  >
                    <Play className="h-4 w-4 fill-black" />
                    <span>
                      {resumeEp.resume_position_sec > 0
                        ? `RESUME S${resumeEp.season_number} E${resumeEp.episode_number}`
                        : `WATCH S${resumeEp.season_number} E${resumeEp.episode_number}`}
                    </span>
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-2 bg-[#232323] border border-[#414141] px-5 py-3 font-display text-base font-extrabold uppercase tracking-wider text-[#bdbdbd]">
                    <Lock className="h-4 w-4" />
                    <span>PLAYBACK UNAVAILABLE</span>
                  </span>
                )}

                <button
                  type="button"
                  onClick={toggleMy4}
                  disabled={my4Busy}
                  className={`inline-flex items-center gap-2 border px-5 py-3 font-display text-base font-extrabold uppercase tracking-wider ${
                    prog.in_my4
                      ? 'border-[#c8ff00] bg-[#050505] text-[#c8ff00]'
                      : 'border-white bg-[#050505] text-white hover:border-[#c8ff00] hover:text-[#c8ff00]'
                  }`}
                >
                  {prog.in_my4 ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  <span>{prog.in_my4 ? `IN ${brand.myListLabel.toUpperCase()}` : `ADD TO ${brand.myListLabel.toUpperCase()}`}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[380px]">
            <ProgrammeArtwork
              imageUrl={prog.image_url}
              paletteKey={prog.palette_key}
              altText={prog.alt_text}
            />
          </div>
        </section>

        {/* Seasons & Episodes */}
        <section aria-label="Episodes" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#414141] pb-3">
            <h2 className="font-display text-3xl font-extrabold uppercase tracking-tight text-white">
              {prog.format === 'film' ? 'Feature Playback & Tracks' : 'Episodes'}
            </h2>
            {seasons.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {seasons.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSeason(s.season_number)}
                    className={`px-4 py-1.5 font-display text-sm font-bold uppercase border ${
                      selectedSeason === s.season_number
                        ? 'bg-[#c8ff00] border-[#c8ff00] text-black'
                        : 'bg-[#050505] border-[#414141] text-white hover:border-[#c8ff00]'
                    }`}
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="divide-y divide-[#2a2a2a] border border-[#414141] bg-[#151515]">
            {visibleEpisodes.map((ep) => {
              const epPlayable = prog.is_available && ep.status === 'published' && !isTierBlocked && !isGuidanceBlocked;
              const pct = ep.duration_seconds > 0 ? Math.round((ep.resume_position_sec / ep.duration_seconds) * 100) : 0;

              return (
                <div
                  key={ep.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 hover:bg-[#1b1b1b] transition-colors"
                >
                  <div className="space-y-1.5 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#bdbdbd] tabular-nums">
                      <span className="font-display text-sm font-bold text-[#c8ff00]">
                        {prog.format === 'film' ? 'FEATURE' : `S${ep.season_number} E${ep.episode_number}`}
                      </span>
                      <span>·</span>
                      <span>{ep.display_duration_minutes} min ({ep.duration_seconds}s demo)</span>
                      {ep.renditions.length > 0 && (
                        <>
                          <span>·</span>
                          <span>{ep.renditions.map((r) => r.label).join(' / ')}</span>
                        </>
                      )}
                      {ep.captions.length > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-white">
                            <Captions className="h-3.5 w-3.5 text-[#c8ff00]" />
                            {ep.captions.map((c) => c.label).join(', ')}
                          </span>
                        </>
                      )}
                      {ep.audioTracks.some((a) => a.is_audio_description === 1) && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[#c59af2]">
                            <Headphones className="h-3.5 w-3.5" />
                            Audio Description
                          </span>
                        </>
                      )}
                    </div>

                    <h3 className="font-display text-2xl font-bold uppercase text-white">
                      {ep.title}
                    </h3>
                    <p className="text-sm text-[#bdbdbd]">{ep.synopsis}</p>

                    {ep.resume_position_sec > 0 && !ep.completed && (
                      <div className="pt-1 max-w-xs">
                        <div className="h-1 w-full bg-[#2a2a2a]">
                          <div className="h-full bg-[#c8ff00]" style={{ width: `${Math.max(5, pct)}%` }} />
                        </div>
                        <p className="mt-1 text-[11px] text-[#c8ff00] tabular-nums">
                          In progress · {ep.resume_position_sec}s / {ep.duration_seconds}s
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {epPlayable ? (
                      <Link
                        href={`/watch/${ep.id}`}
                        className="inline-flex items-center gap-2 bg-[#c8ff00] hover:bg-[#b2e600] px-4 py-2.5 font-display text-sm font-extrabold uppercase tracking-wider text-black"
                      >
                        <Play className="h-4 w-4 fill-black" />
                        <span>{ep.resume_position_sec > 0 && !ep.completed ? 'RESUME' : 'PLAY'}</span>
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 border border-[#414141] bg-[#050505] px-4 py-2.5 font-display text-sm font-bold uppercase text-[#bdbdbd]">
                        <Lock className="h-3.5 w-3.5" />
                        <span>{ep.status === 'unavailable' ? 'MEDIA UNAVAILABLE' : 'UNAVAILABLE'}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Related Programmes */}
        {related.length > 0 && (
          <section aria-label="Related programmes" className="space-y-4">
            <div className="inline-block bg-[#c59af2] px-4 py-1.5">
              <h2 className="font-display text-2xl font-extrabold uppercase text-black">
                MORE IN {prog.genre.toUpperCase()}
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {related.map((item) => (
                <ProgrammeCard
                  key={item.id}
                  href={`/programmes/${item.slug}`}
                  title={item.title}
                  imageUrl={item.image_url}
                  paletteKey={item.palette_key}
                  altText={item.alt_text}
                  subline={`${item.genre} · ${item.format === 'film' ? 'Film' : `${item.episode_count} eps`}`}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer brand={brand} />
    </div>
  );
}
