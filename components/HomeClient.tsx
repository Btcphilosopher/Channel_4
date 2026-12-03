'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Play, Check, Plus, ArrowRight } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import { ProgrammeArtwork } from './ProgrammeArtwork';
import { ProgrammeCard } from './ProgrammeCard';
import type { BrandConfig } from '@/lib/branding';
import type { ContinueWatchingItem, ProgrammeSummary } from '@/lib/catalogue';

interface LiveChannelSummary {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  now: { title: string } | null;
}

interface HomeClientProps {
  initialBrand: BrandConfig;
  initialProfile: ProfileSummary;
  initialProfiles: ProfileSummary[];
  initialHero: ProgrammeSummary | null;
  initialContinueWatching: ContinueWatchingItem[];
  initialLiveChannel: LiveChannelSummary | null;
  initialProgrammes: ProgrammeSummary[];
}

const DISCOVERY_GENRES = ['Drama', 'Comedy', 'Documentaries', 'Reality', 'Film'] as const;

export function HomeClient({
  initialBrand,
  initialProfile,
  initialProfiles,
  initialHero,
  initialContinueWatching,
  initialLiveChannel,
  initialProgrammes,
}: HomeClientProps) {
  const [brand, setBrand] = useState(initialBrand);
  const [profile, setProfile] = useState(initialProfile);
  const [profiles, setProfiles] = useState(initialProfiles);
  const [hero, setHero] = useState(initialHero);
  const [continueWatching, setContinueWatching] = useState(initialContinueWatching);
  const [liveChannel, setLiveChannel] = useState(initialLiveChannel);
  const [programmes, setProgrammes] = useState(initialProgrammes);
  const [selectedGenre, setSelectedGenre] = useState<string>('Drama');
  const [my4Busy, setMy4Busy] = useState(false);
  const [my4Error, setMy4Error] = useState<string | null>(null);

  async function refreshHomeData() {
    const res = await fetch('/api/home', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setBrand(data.brand);
    setProfile(data.profile);
    setProfiles(data.profiles);
    setHero(data.hero);
    setContinueWatching(data.continueWatching ?? []);
    setLiveChannel(data.liveChannel ?? null);
    setProgrammes(data.programmes ?? []);
  }

  async function toggleHeroMy4() {
    if (!hero || my4Busy) return;
    const prev = hero.in_my4;
    const nextAction = prev ? 'remove' : 'add';
    setMy4Error(null);
    // Optimistic update
    setHero({ ...hero, in_my4: !prev });
    setMy4Busy(true);
    try {
      const res = await fetch('/api/my4', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
        body: JSON.stringify({ seriesId: hero.id, action: nextAction }),
      });
      if (!res.ok) throw new Error('Could not update watchlist');
    } catch {
      // Rollback on error
      setHero({ ...hero, in_my4: prev });
      setMy4Error('Could not update watchlist. Please try again.');
    } finally {
      setMy4Busy(false);
    }
  }

  // Discovery grid: exclude hero and continue-watching-duplicated items when Drama is selected so South Circular / The Flats / Hacked Britain / The Interview shine cleanly
  const discoveryItems = programmes.filter((p) => {
    if (selectedGenre === 'All') return p.id !== hero?.id;
    if (selectedGenre === 'Film') {
      return p.format === 'film' || p.genre.toLowerCase() === 'film';
    }
    return p.genre.toLowerCase() === selectedGenre.toLowerCase() && p.id !== hero?.id;
  });

  // Prioritise South Circular, The Flats, Hacked Britain, The Interview for Drama discovery matching reference
  const sortedDiscovery = [...discoveryItems].sort((a, b) => {
    const refOrder = ['south-circular', 'the-flats', 'hacked-britain', 'the-interview'];
    const ia = refOrder.indexOf(a.slug);
    const ib = refOrder.indexOf(b.slug);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.featured_rank - b.featured_rank;
  });

  const heroTitleWords = (hero?.title ?? 'Out of Hours').toUpperCase().split(' ');

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header
        brand={brand}
        activeProfile={profile}
        profiles={profiles}
        onProfileSwitched={() => {
          void refreshHomeData();
        }}
      />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-4 pb-6 space-y-8">
        {/* Split Hero */}
        {hero && (
          <section aria-label="Featured programme" className="grid grid-cols-1 lg:grid-cols-12 items-stretch bg-[#050505]">
            {/* Left Editorial Panel */}
            <div className="lg:col-span-4 flex flex-col justify-between py-3 lg:pr-7 lg:border-r-[4px] lg:border-[#c8ff00]">
              <div>
                <span className="inline-block bg-[#c8ff00] px-3 py-1 font-display text-[15px] font-extrabold uppercase tracking-wider text-black">
                  {hero.kicker || 'NEW ORIGINAL DRAMA'}
                </span>

                <h1 className="mt-4 font-display text-[64px] sm:text-[76px] xl:text-[84px] font-extrabold uppercase leading-[0.86] tracking-tight text-white">
                  {heroTitleWords.map((word, idx) => (
                    <span key={idx} className="block">
                      {word}
                    </span>
                  ))}
                </h1>

                <p className="mt-4 text-[16px] leading-snug text-white max-w-sm">
                  {hero.tagline}
                </p>

                <p className="mt-2 text-[13px] font-medium text-[#bdbdbd] tabular-nums">
                  {hero.genre} · {hero.format === 'film' ? 'Feature Film' : `${hero.episode_count} episodes`}
                </p>
              </div>

              <div className="mt-6">
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href={hero.first_episode_id ? `/watch/${hero.first_episode_id}` : `/programmes/${hero.slug}`}
                    className="inline-flex items-center gap-2.5 bg-[#c8ff00] hover:bg-[#b2e600] px-5 py-3 font-display text-[17px] font-extrabold uppercase tracking-wider text-black transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>STREAM NOW</span>
                    <Play className="h-4 w-4 fill-black" />
                  </Link>

                  <button
                    type="button"
                    onClick={toggleHeroMy4}
                    disabled={my4Busy}
                    className={`inline-flex items-center gap-2 border px-5 py-3 font-display text-[17px] font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap shrink-0 ${
                      hero.in_my4
                        ? 'border-[#c8ff00] bg-[#151515] text-[#c8ff00]'
                        : 'border-white bg-[#050505] text-white hover:border-[#c8ff00] hover:text-[#c8ff00]'
                    }`}
                  >
                    {hero.in_my4 ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    <span>{hero.in_my4 ? `IN ${brand.myListLabel.toUpperCase()}` : `ADD TO ${brand.myListLabel.toUpperCase()}`}</span>
                  </button>
                </div>

                {my4Error && <p className="mt-2 text-xs text-red-400">{my4Error}</p>}

                <div className="mt-3">
                  <Link
                    href={`/programmes/${hero.slug}`}
                    className="text-xs font-medium text-[#bdbdbd] hover:text-[#c8ff00] underline underline-offset-4"
                  >
                    View all episodes &amp; programme details
                  </Link>
                </div>
              </div>
            </div>

            {/* Right Cinematic Photograph */}
            <div className="lg:col-span-8 relative mt-4 lg:mt-0 min-h-[260px] sm:min-h-[380px] lg:min-h-[450px] overflow-hidden bg-[#151515]">
              <Link href={`/programmes/${hero.slug}`} className="block h-full w-full group">
                <ProgrammeArtwork
                  imageUrl={hero.image_url}
                  paletteKey={hero.palette_key}
                  altText={hero.alt_text}
                  className="transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                />
                <span className="absolute bottom-3.5 right-3.5 bg-[#c8ff00] px-2.5 py-1 font-display text-sm font-extrabold uppercase text-black">
                  E1
                </span>
              </Link>
            </div>
          </section>
        )}

        {/* Continue Watching + Compact Live Now Panel */}
        {continueWatching.length > 0 ? (
          <section aria-label="Continue watching">
            <div className="flex flex-col lg:flex-row lg:items-center gap-4 mb-4">
              <h2 className="font-display text-[28px] sm:text-[34px] font-extrabold uppercase leading-none tracking-tight text-white shrink-0">
                PICK UP WHERE YOU LEFT OFF
              </h2>

              <div className="hidden lg:block h-[3px] flex-1 bg-[#c8ff00]" aria-hidden="true" />

              {liveChannel && (
                <div className="flex items-center justify-between gap-4 border border-[#414141] bg-[#151515] px-3 py-2 shrink-0">
                  <div className="flex items-center gap-3">
                    <span className="bg-[#c8ff00] px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider text-black">
                      LIVE NOW
                    </span>
                    <div>
                      <div className="text-sm font-bold leading-tight text-white">
                        {brand.liveChannelName}
                      </div>
                      <div className="text-[11px] leading-tight text-[#bdbdbd]">
                        {brand.liveDemoLabel}
                      </div>
                    </div>
                  </div>
                  <span className="h-7 w-[1px] bg-[#414141]" aria-hidden="true" />
                  <Link
                    href="/live"
                    className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-white hover:text-[#c8ff00] whitespace-nowrap"
                  >
                    <span>WATCH LIVE</span>
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </Link>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {continueWatching.map((item) => (
                <ProgrammeCard
                  key={item.progress_id}
                  href={`/watch/${item.episode_id}`}
                  title={item.series_title}
                  imageUrl={item.image_url}
                  paletteKey={item.palette_key}
                  altText={item.series_title}
                  progressPct={item.progress_pct}
                  subline={`S${item.season_number} E${item.episode_number} · ${item.remaining_minutes} min left`}
                />
              ))}
            </div>
          </section>
        ) : (
          /* When profile has no viewing history, hide Continue Watching and keep Live Now banner accessible */
          liveChannel && (
            <section aria-label="Live broadcast notice" className="flex flex-wrap items-center justify-between gap-4 border border-[#414141] bg-[#151515] px-4 py-3">
              <div className="flex items-center gap-3">
                <span className="bg-[#c8ff00] px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider text-black">
                  LIVE NOW
                </span>
                <span className="text-sm font-bold text-white">{brand.liveChannelName}</span>
                <span className="text-xs text-[#bdbdbd]">·</span>
                <span className="text-xs text-[#bdbdbd]">{brand.liveDemoLabel}</span>
                {liveChannel.now && (
                  <>
                    <span className="text-xs text-[#bdbdbd]">·</span>
                    <span className="text-xs text-white">{liveChannel.now.title}</span>
                  </>
                )}
              </div>
              <Link
                href="/live"
                className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold uppercase tracking-wider text-[#c8ff00] hover:underline"
              >
                <span>WATCH LIVE</span>
                <Play className="h-3.5 w-3.5 fill-current" />
              </Link>
            </section>
          )
        )}

        {/* Discovery Section: DIFFERENT LOOKS GOOD. */}
        <section aria-label="Discover programmes">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5">
            <div className="inline-block bg-[#c59af2] px-4 py-2 self-start">
              <h2 className="font-display text-[30px] sm:text-[38px] font-extrabold uppercase leading-none tracking-tight text-black">
                DIFFERENT LOOKS GOOD.
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5" role="group" aria-label="Filter programmes by category">
              {DISCOVERY_GENRES.map((genre) => {
                const active = selectedGenre.toLowerCase() === genre.toLowerCase();
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(active ? 'All' : genre)}
                    className={`px-4 py-2 font-display text-[15px] font-extrabold uppercase tracking-wider border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#c8ff00] border-[#c8ff00] text-black'
                        : 'bg-[#050505] border-[#bdbdbd]/70 text-white hover:border-[#c8ff00] hover:text-[#c8ff00]'
                    }`}
                  >
                    {genre.toUpperCase()}
                  </button>
                );
              })}
            </div>
          </div>

          {sortedDiscovery.length === 0 ? (
            <div className="border border-[#414141] bg-[#151515] p-8 text-center">
              <p className="text-sm text-[#bdbdbd]">No programmes found in {selectedGenre}.</p>
              <button
                type="button"
                onClick={() => setSelectedGenre('All')}
                className="mt-3 bg-[#c8ff00] px-4 py-2 font-display text-sm font-bold uppercase text-black"
              >
                Show all genres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {sortedDiscovery.slice(0, 4).map((prog) => (
                <ProgrammeCard
                  key={prog.id}
                  href={`/programmes/${prog.slug}`}
                  title={prog.title}
                  imageUrl={prog.image_url}
                  paletteKey={prog.palette_key}
                  altText={prog.alt_text}
                  statusTag={
                    !prog.is_available
                      ? 'Unavailable'
                      : prog.required_tier === 'plus'
                        ? '4+'
                        : null
                  }
                />
              ))}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <Link
              href={`/shows${selectedGenre !== 'All' ? `?genre=${encodeURIComponent(selectedGenre)}` : ''}`}
              className="inline-flex items-center gap-1.5 font-display text-sm font-bold uppercase tracking-wider text-[#bdbdbd] hover:text-[#c8ff00]"
            >
              <span>Browse full directory ({programmes.length} programmes)</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <Footer brand={brand} />
    </div>
  );
}
