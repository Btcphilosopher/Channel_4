'use client';

import React, { useState } from 'react';
import Image from 'next/image';

interface Props {
  imageUrl: string | null;
  paletteKey: string;
  altText: string;
  className?: string;
}

export function ProgrammeArtwork({ imageUrl, paletteKey, altText, className = '' }: Props) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imageUrl && !imgFailed) {
    return (
      <Image
        src={imageUrl}
        alt={altText}
        fill
        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }

  // Bespoke editorial CSS architectural compositions for non-photographic / fallback slots
  switch (paletteKey) {
    case 'lilac-brutalist':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-b from-[#b4a7f5] via-[#9d8ee8] to-[#7466c4] ${className}`}
        >
          {/* Brutalist estate tower silhouette */}
          <div className="absolute bottom-0 right-4 h-[86%] w-[52%] bg-[#2d2942] shadow-2xl">
            <div className="grid grid-cols-5 gap-1.5 p-2.5">
              {Array.from({ length: 30 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`h-2.5 ${idx % 7 === 0 ? 'bg-[#f4e898]' : idx % 3 === 0 ? 'bg-[#484366]' : 'bg-[#191628]'}`}
                />
              ))}
            </div>
          </div>
          <div className="absolute bottom-0 right-[54%] h-[58%] w-[18%] bg-[#3e3959]" />
        </div>
      );

    case 'emerald-shadow':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#021a12] via-[#064e3b] to-[#022c22] ${className}`}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_68%_45%,rgba(16,185,129,0.45),transparent_58%)]" />
          {/* Hooded figure silhouette */}
          <div className="absolute bottom-0 right-8 h-[78%] w-[38%] rounded-t-[60px] bg-[#040b08] shadow-[0_0_40px_rgba(16,185,129,0.3)]" />
          <div className="absolute inset-x-0 top-6 h-[1px] bg-emerald-400/20" />
          <div className="absolute inset-x-0 top-12 h-[1px] bg-emerald-400/15" />
          <div className="absolute inset-x-0 top-20 h-[1px] bg-emerald-400/10" />
        </div>
      );

    case 'crimson-studio':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-tr from-[#5c0a0a] via-[#991b1b] to-[#dc2626] ${className}`}
        >
          <div className="absolute right-0 top-0 h-full w-[52%] bg-gradient-to-l from-black/55 to-transparent" />
          <div className="absolute bottom-0 right-10 h-[76%] w-[34%] rounded-t-full bg-[#e4b8a8]/25 blur-[1px]" />
          <div className="absolute right-14 top-6 h-24 w-24 rounded-full border border-white/20" />
        </div>
      );

    case 'teal-waterway':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-b from-[#0f3f4a] via-[#134e5e] to-[#0a262e] ${className}`}
        >
          <div className="absolute bottom-10 inset-x-0 h-[2px] bg-[#c8ff00]/60" />
          <div className="absolute bottom-6 inset-x-6 h-[1px] bg-white/30" />
          <div className="absolute bottom-11 right-8 h-10 w-36 bg-[#07181d] border-t-2 border-[#c59af2]" />
        </div>
      );

    case 'ochre-oven':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#451a03] via-[#92400e] to-[#d97706] ${className}`}
        >
          <div className="absolute right-8 top-8 h-28 w-28 rounded-full bg-[#fef3c7]/20" />
          <div className="absolute bottom-0 right-0 h-20 w-full bg-gradient-to-t from-black/70 to-transparent" />
        </div>
      );

    case 'cobalt-nightbus':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#1d4ed8] to-[#1e1b4b] ${className}`}
        >
          <div className="absolute bottom-6 right-6 h-16 w-40 border border-[#c8ff00]/50 bg-[#090d1f]" />
          <div className="absolute bottom-10 right-10 h-3 w-3 rounded-full bg-[#c8ff00]" />
          <div className="absolute bottom-10 right-36 h-3 w-3 rounded-full bg-red-500" />
        </div>
      );

    case 'moss-concrete':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#1f2421] via-[#36423a] to-[#4b5d4e] ${className}`}
        >
          <div className="absolute inset-y-0 right-8 w-16 bg-white/10" />
          <div className="absolute bottom-0 inset-x-0 h-12 bg-black/55" />
        </div>
      );

    case 'indigo-northsea':
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-b from-[#1e1b4b] via-[#312e81] to-[#09090b] ${className}`}
        >
          <div className="absolute bottom-12 inset-x-0 h-[1px] bg-[#c59af2]/60" />
          <div className="absolute right-8 top-8 h-4 w-4 bg-[#c8ff00]" />
        </div>
      );

    default:
      return (
        <div
          aria-label={altText}
          className={`relative h-full w-full overflow-hidden bg-gradient-to-br from-[#18181b] via-[#27272a] to-[#09090b] ${className}`}
        />
      );
  }
}
