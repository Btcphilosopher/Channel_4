'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Search, User, Menu, X, Check, Shield } from 'lucide-react';
import { BrandMark } from './BrandMark';
import type { BrandConfig } from '@/lib/branding';

export interface ProfileSummary {
  id: string;
  name: string;
  avatar_tone: string;
  maturity_limit: number;
}

interface HeaderProps {
  brand: BrandConfig;
  activeProfile?: ProfileSummary;
  profiles?: ProfileSummary[];
  onProfileSwitched?: (profileId: string) => void;
}

export function Header({ brand, activeProfile, profiles = [], onProfileSwitched }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Array<{ id: string; slug: string; title: string; genre: string; kind: string }>>([]);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(data.suggestions ?? []);
        }
      } catch {
        // Ignore transient suggestion failures
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  async function switchProfile(profileId: string) {
    setProfileMenuOpen(false);
    await fetch('/api/profiles/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ profileId }),
    });
    if (onProfileSwitched) {
      onProfileSwitched(profileId);
    } else {
      router.refresh();
    }
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    setSearchOpen(false);
    router.push(q ? `/shows?q=${encodeURIComponent(q)}` : '/shows');
  }

  const navItems = [
    { href: '/', label: 'HOME', match: (p: string) => p === '/' },
    { href: '/shows', label: 'SHOWS', match: (p: string) => p.startsWith('/shows') || p.startsWith('/programmes') },
    { href: '/live', label: 'LIVE TV', match: (p: string) => p.startsWith('/live') },
    { href: '/categories', label: 'CATEGORIES', match: (p: string) => p.startsWith('/categories') },
    { href: '/my4', label: brand.myListLabel.toUpperCase(), match: (p: string) => p.startsWith('/my4') },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[#414141] bg-[#050505]">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Configurable geometric mark + nav links */}
        <div className="flex items-center gap-6 lg:gap-9 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none"
            aria-label={`${brand.brandName} Home`}
          >
            <BrandMark shortMark={brand.shortMark} />
          </Link>

          <nav className="hidden md:flex items-center gap-6 lg:gap-8" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative py-5 font-display text-[17px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors duration-150 ${
                    active ? 'text-white' : 'text-[#bdbdbd] hover:text-white'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#c8ff00]" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: Search + Divider + Profile */}
        <div className="flex items-center gap-3 sm:gap-4 shrink-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            className="flex items-center gap-2 px-2 py-2 font-display text-[16px] font-bold uppercase tracking-wider text-white hover:text-[#c8ff00] transition-colors whitespace-nowrap shrink-0"
            aria-expanded={searchOpen}
            aria-label="Search programmes"
          >
            <Search className="h-4 w-4" strokeWidth={2.2} />
            <span className="hidden sm:inline">SEARCH</span>
          </button>

          <span className="hidden sm:inline-block h-5 w-[1px] bg-[#414141]" aria-hidden="true" />

          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((v) => !v)}
              className="flex items-center gap-2 px-2 py-2 font-display text-[16px] font-bold uppercase tracking-wider text-white hover:text-[#c8ff00] transition-colors whitespace-nowrap shrink-0"
              aria-expanded={profileMenuOpen}
              aria-label="Profile and account menu"
            >
              <User className="h-4 w-4" strokeWidth={2.2} />
              <span className="hidden sm:inline">
                {activeProfile ? activeProfile.name.toUpperCase() : 'PROFILE'}
              </span>
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 border border-[#414141] bg-[#151515] p-3 shadow-2xl z-50">
                <div className="pb-2 mb-2 border-b border-[#2a2a2a]">
                  <p className="text-[11px] uppercase tracking-wider text-[#bdbdbd]">Switch profile</p>
                </div>
                <div className="space-y-1">
                  {profiles.map((p) => {
                    const isCurrent = p.id === activeProfile?.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => switchProfile(p.id)}
                        className={`flex w-full items-center justify-between px-2.5 py-2 text-left text-sm transition-colors ${
                          isCurrent ? 'bg-[#232323] text-[#c8ff00]' : 'text-white hover:bg-[#232323]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            className="inline-block h-3 w-3 shrink-0"
                            style={{ backgroundColor: p.avatar_tone }}
                          />
                          <span className="font-semibold">{p.name}</span>
                          {p.maturity_limit < 18 && (
                            <span className="text-[11px] text-[#bdbdbd]">{p.maturity_limit}+</span>
                          )}
                        </span>
                        {isCurrent && <Check className="h-4 w-4 text-[#c8ff00]" />}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 pt-2.5 border-t border-[#2a2a2a] flex flex-col gap-1">
                  <Link
                    href="/account"
                    onClick={() => setProfileMenuOpen(false)}
                    className="px-2.5 py-2 text-sm text-white hover:bg-[#232323] hover:text-[#c8ff00]"
                  >
                    Account, Profiles &amp; 4+
                  </Link>
                  <Link
                    href="/admin"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2 px-2.5 py-2 text-sm text-[#c59af2] hover:bg-[#232323]"
                  >
                    <Shield className="h-3.5 w-3.5" />
                    Studio Admin
                  </Link>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 text-white hover:text-[#c8ff00]"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Expandable Search Bar with Debounced Suggestions */}
      {searchOpen && (
        <div className="border-t border-[#414141] bg-[#151515]">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-4">
            <form onSubmit={submitSearch} className="flex items-center gap-3">
              <Search className="h-5 w-5 text-[#c8ff00] shrink-0" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  if (val.trim().length < 2) setSuggestions([]);
                }}
                placeholder="Search programmes, episodes, genres..."
                className="w-full bg-[#050505] border border-[#414141] px-3.5 py-2.5 text-sm text-white placeholder-[#bdbdbd] focus:border-[#c8ff00] focus:outline-none"
              />
              <button
                type="submit"
                className="bg-[#c8ff00] px-5 py-2.5 font-display text-sm font-bold uppercase tracking-wider text-black hover:bg-[#b2e600] whitespace-nowrap shrink-0"
              >
                SEARCH
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="border border-[#414141] px-3 py-2.5 text-sm text-[#bdbdbd] hover:text-white"
              >
                Close
              </button>
            </form>

            {suggestions.length > 0 && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {suggestions.map((s) => (
                  <Link
                    key={`${s.kind}-${s.id}`}
                    href={`/programmes/${s.slug}`}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center justify-between border border-[#2a2a2a] bg-[#050505] px-3 py-2 text-sm hover:border-[#c8ff00]"
                  >
                    <span className="font-semibold text-white truncate">{s.title}</span>
                    <span className="ml-2 text-xs text-[#bdbdbd] shrink-0">{s.genre}</span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav className="md:hidden border-t border-[#414141] bg-[#050505] px-4 py-3 space-y-1" aria-label="Mobile navigation">
          {navItems.map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`block px-3 py-2.5 font-display text-lg font-bold uppercase tracking-wider ${
                  active ? 'bg-[#c8ff00] text-black' : 'text-white hover:bg-[#151515]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
