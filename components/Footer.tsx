import React from 'react';
import Link from 'next/link';
import type { BrandConfig } from '@/lib/branding';

export function Footer({ brand }: { brand: BrandConfig }) {
  return (
    <footer className="mt-14 border-t border-[#414141] bg-[#050505]">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <nav className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#bdbdbd]" aria-label="Footer links">
          <Link href="/shows" className="hover:text-white transition-colors">
            Shows
          </Link>
          <Link href="/live" className="hover:text-white transition-colors">
            Live TV
          </Link>
          <Link href="/categories" className="hover:text-white transition-colors">
            Categories
          </Link>
          <Link href="/my4" className="hover:text-white transition-colors">
            {brand.myListLabel}
          </Link>
          <Link href="/account" className="hover:text-white transition-colors">
            Account &amp; Profiles
          </Link>
          <Link href="/admin" className="hover:text-[#c59af2] transition-colors">
            Studio Admin
          </Link>
          <Link href="/docs" className="hover:text-[#c8ff00] transition-colors">
            Architecture &amp; Docs
          </Link>
        </nav>

        <p className="text-xs text-[#bdbdbd] sm:text-right">
          {brand.footerNotice}
        </p>
      </div>
    </footer>
  );
}
