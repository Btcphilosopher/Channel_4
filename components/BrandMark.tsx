import React from 'react';

export function BrandMark({ shortMark = '4' }: { shortMark?: string }) {
  if (shortMark !== '4') {
    return (
      <span className="inline-flex h-8 min-w-8 items-center justify-center border border-white bg-black px-2 font-display text-2xl font-extrabold leading-none text-white">
        {shortMark}
      </span>
    );
  }

  // Modular geometric block "4" mark built from pure CSS architectural blocks
  return (
    <span className="relative inline-block h-8 w-7 shrink-0" aria-hidden="true">
      {/* Upper diagonal / vertical stem */}
      <span className="absolute left-[13px] top-0 h-[18px] w-[5px] bg-white" />
      <span className="absolute left-[5px] top-[6px] h-[12px] w-[4px] -skew-x-[28deg] bg-white" />
      {/* Horizontal crossbar */}
      <span className="absolute left-0 top-[18px] h-[4px] w-[24px] bg-white" />
      {/* Lower vertical stem */}
      <span className="absolute left-[13px] top-[22px] h-[10px] w-[5px] bg-white" />
      {/* Top-left accent block */}
      <span className="absolute left-0 top-[2px] h-[5px] w-[4px] bg-[#c8ff00]" />
    </span>
  );
}
