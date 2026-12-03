'use client';

import React from 'react';
import Link from 'next/link';
import { ProgrammeArtwork } from './ProgrammeArtwork';

interface CardProps {
  href: string;
  title: string;
  imageUrl: string | null;
  paletteKey: string;
  altText: string;
  progressPct?: number;
  subline?: string;
  statusTag?: string | null;
}

export function ProgrammeCard({
  href,
  title,
  imageUrl,
  paletteKey,
  altText,
  progressPct,
  subline,
  statusTag,
}: CardProps) {
  return (
    <Link
      href={href}
      className="group block bg-[#151515] border border-[#2a2a2a] hover:border-[#c8ff00] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c8ff00]"
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#232323]">
        <ProgrammeArtwork
          imageUrl={imageUrl}
          paletteKey={paletteKey}
          altText={altText}
          className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
        {/* Editorial scrim ensuring 4.5:1 contrast for overlaid title */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/25 to-transparent" />

        {statusTag && (
          <span className="absolute right-2.5 top-2.5 bg-[#050505]/90 border border-[#414141] px-2 py-0.5 font-display text-xs font-bold uppercase tracking-wider text-[#c8ff00]">
            {statusTag}
          </span>
        )}

        <div className="absolute bottom-3 left-3.5 right-3.5">
          <h3 className="font-display text-[26px] sm:text-[28px] font-extrabold uppercase leading-[0.9] tracking-tight text-white drop-shadow-sm text-balance">
            {title}
          </h3>
        </div>
      </div>

      {typeof progressPct === 'number' && (
        <div className="h-[3px] w-full bg-[#2a2a2a]" aria-label={`${progressPct}% watched`}>
          <div
            className="h-full bg-[#c8ff00] transition-all"
            style={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
          />
        </div>
      )}

      {subline && (
        <div className="px-3.5 py-2.5 text-[13px] font-medium text-[#bdbdbd] tabular-nums truncate">
          {subline}
        </div>
      )}
    </Link>
  );
}
