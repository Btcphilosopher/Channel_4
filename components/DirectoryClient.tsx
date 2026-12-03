'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import { ProgrammeCard } from './ProgrammeCard';
import type { BrandConfig } from '@/lib/branding';
import type { ProgrammeSummary } from '@/lib/catalogue';

interface DirectoryItem extends ProgrammeSummary {
  recommendation_reason?: string;
}

interface DirectoryClientProps {
  brand: BrandConfig;
  profile: ProfileSummary & { personalisation_enabled: number };
  profiles: ProfileSummary[];
  initialItems: DirectoryItem[];
  initialTotal: number;
  pageTitle: string;
  pageSubtitle: string;
  defaultGenre?: string;
}

const GENRES = ['All', 'Drama', 'Comedy', 'Documentaries', 'Reality', 'Film'];
const COLLECTIONS = ['all', 'New British Originals', 'Current Affairs', 'Comedy Nights', 'Britain in Focus', 'Film4 Showcase', '4+ Exclusives'];

export function DirectoryClient({
  brand,
  profile,
  profiles,
  initialItems,
  initialTotal,
  pageTitle,
  pageSubtitle,
  defaultGenre = 'All',
}: DirectoryClientProps) {
  const router = useRouter();
  const sp = useSearchParams();

  const [q, setQ] = useState(sp.get('q') ?? '');
  const [genre, setGenre] = useState(sp.get('genre') ?? defaultGenre);
  const [format, setFormat] = useState(sp.get('format') ?? 'all');
  const [collection, setCollection] = useState(sp.get('collection') ?? 'all');
  const [sort, setSort] = useState(sp.get('sort') ?? 'featured');
  const [personalise, setPersonalise] = useState<boolean>(
    sp.get('personalise') !== null ? sp.get('personalise') === '1' : Boolean(profile.personalisation_enabled)
  );
  const [page, setPage] = useState(Math.max(1, Number(sp.get('page') ?? 1) || 1));

  const [items, setItems] = useState<DirectoryItem[]>(initialItems);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(Math.max(1, Math.ceil(initialTotal / 8)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<Array<{ id: string; slug: string; title: string; genre: string }>>([]);

  const fetchCatalogue = useCallback(
    async (opts: { q: string; genre: string; format: string; collection: string; sort: string; personalise: boolean; page: number }) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (opts.q.trim()) params.set('q', opts.q.trim());
        if (opts.genre !== 'All') params.set('genre', opts.genre);
        if (opts.format !== 'all') params.set('format', opts.format);
        if (opts.collection !== 'all') params.set('collection', opts.collection);
        if (opts.sort !== 'featured') params.set('sort', opts.sort);
        params.set('personalise', opts.personalise ? '1' : '0');
        params.set('page', String(opts.page));
        params.set('pageSize', '8');

        // Persist filters in URL without hard navigation
        const basePath = window.location.pathname;
        router.replace(`${basePath}?${params.toString()}`, { scroll: false });

        const res = await fetch(`/api/catalogue?${params.toString()}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Failed to load catalogue');
        const json = await res.json();
        setItems(json.items ?? []);
        setTotal(json.total ?? 0);
        setTotalPages(json.totalPages ?? 1);
      } catch {
        setError('Could not load programmes. Please retry.');
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  // Debounced search suggestions + automatic filter refresh
  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchCatalogue({ q, genre, format, collection, sort, personalise, page });
    }, 220);
    return () => clearTimeout(timer);
  }, [q, genre, format, collection, sort, personalise, page, fetchCatalogue]);

  useEffect(() => {
    if (q.trim().length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(q.trim())}`);
        if (res.ok) {
          const d = await res.json();
          setSuggestions(d.suggestions ?? []);
        }
      } catch {
        // ignore
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [q]);

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={profile} profiles={profiles} />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#414141] pb-5">
          <div>
            <div className="inline-block bg-[#c59af2] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
              {pageTitle}
            </div>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
              {pageSubtitle}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 border border-[#414141] bg-[#151515] px-3 py-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={personalise}
                onChange={(e) => {
                  setPersonalise(e.target.checked);
                  setPage(1);
                }}
                className="accent-[#c8ff00]"
              />
              <span>Transparent personalisation {personalise ? 'On' : 'Off'}</span>
            </label>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="space-y-4 border border-[#414141] bg-[#151515] p-4 sm:p-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-[#c8ff00]" />
              <input
                type="search"
                value={q}
                onChange={(e) => {
                  const val = e.target.value;
                  setQ(val);
                  setPage(1);
                  if (val.trim().length < 2) setSuggestions([]);
                }}
                placeholder="Search series, films, or episode titles..."
                aria-label="Search programmes and episodes"
                className="w-full bg-[#050505] border border-[#414141] pl-9 pr-3 py-2.5 text-sm text-white placeholder-[#bdbdbd] focus:border-[#c8ff00] focus:outline-none"
              />
              {suggestions.length > 0 && q.trim().length >= 2 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {suggestions.slice(0, 4).map((s) => (
                    <Link
                      key={s.id}
                      href={`/programmes/${s.slug}`}
                      className="border border-[#414141] bg-[#050505] px-2.5 py-1 text-xs text-[#bdbdbd] hover:border-[#c8ff00] hover:text-[#c8ff00]"
                    >
                      {s.title}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-3">
              <select
                value={format}
                aria-label="Filter by format"
                onChange={(e) => {
                  setFormat(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white focus:border-[#c8ff00] focus:outline-none"
              >
                <option value="all">All Formats (Series &amp; Films)</option>
                <option value="series">Series Only</option>
                <option value="film">Films Only</option>
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={collection}
                aria-label="Editorial collection"
                onChange={(e) => {
                  setCollection(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white focus:border-[#c8ff00] focus:outline-none"
              >
                {COLLECTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? 'All Collections' : c}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                value={sort}
                aria-label="Sort programmes"
                onChange={(e) => {
                  setSort(e.target.value);
                  setPage(1);
                }}
                className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white focus:border-[#c8ff00] focus:outline-none"
              >
                <option value="featured">Featured Order</option>
                <option value="newest">Recently Updated</option>
                <option value="az">A – Z</option>
              </select>
            </div>
          </div>

          {/* Genre Filter Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#bdbdbd] mr-1" />
            {GENRES.map((g) => {
              const active = genre.toLowerCase() === g.toLowerCase();
              return (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setGenre(g);
                    setPage(1);
                  }}
                  className={`px-3.5 py-1.5 font-display text-sm font-bold uppercase tracking-wider border transition-colors ${
                    active
                      ? 'bg-[#c8ff00] border-[#c8ff00] text-black'
                      : 'bg-[#050505] border-[#414141] text-white hover:border-[#c8ff00]'
                  }`}
                >
                  {g}
                </button>
              );
            })}
            <span className="ml-auto text-xs text-[#bdbdbd] tabular-nums">
              {total} {total === 1 ? 'programme' : 'programmes'}
            </span>
          </div>
        </div>

        {/* Results Grid */}
        {error ? (
          <div className="border border-red-500/60 bg-[#151515] p-8 text-center space-y-3">
            <p className="text-sm text-red-200">{error}</p>
            <button
              type="button"
              onClick={() => void fetchCatalogue({ q, genre, format, collection, sort, personalise, page })}
              className="bg-[#c8ff00] px-4 py-2 font-display text-sm font-bold uppercase text-black"
            >
              Retry
            </button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-[16/10] bg-[#151515] border border-[#2a2a2a] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="border border-[#414141] bg-[#151515] p-10 text-center space-y-3">
            <p className="font-display text-2xl uppercase text-white">No matching programmes</p>
            <p className="text-sm text-[#bdbdbd]">Try clearing your search query or selecting All genres.</p>
            <button
              type="button"
              onClick={() => {
                setQ('');
                setGenre('All');
                setFormat('all');
                setCollection('all');
                setPage(1);
              }}
              className="bg-[#c8ff00] px-5 py-2 font-display text-sm font-bold uppercase text-black"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {items.map((prog) => (
              <div key={prog.id} className="flex flex-col">
                <ProgrammeCard
                  href={`/programmes/${prog.slug}`}
                  title={prog.title}
                  imageUrl={prog.image_url}
                  paletteKey={prog.palette_key}
                  altText={prog.alt_text}
                  statusTag={!prog.is_available ? 'Unavailable' : prog.required_tier === 'plus' ? '4+' : null}
                  subline={`${prog.genre} · ${prog.format === 'film' ? 'Film' : `${prog.episode_count} episodes`}`}
                />
                {prog.recommendation_reason && (
                  <p className="mt-1 px-1 text-[11px] text-[#bdbdbd] truncate">
                    {prog.recommendation_reason}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#414141] pt-4">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1.5 border border-[#414141] px-4 py-2 text-xs font-bold uppercase disabled:opacity-40 hover:border-[#c8ff00]"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>
            <span className="text-xs text-[#bdbdbd] tabular-nums">
              Page {page} of {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1.5 border border-[#414141] px-4 py-2 text-xs font-bold uppercase disabled:opacity-40 hover:border-[#c8ff00]"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </main>

      <Footer brand={brand} />
    </div>
  );
}
