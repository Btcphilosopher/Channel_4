'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Shield,
  Upload,
  RefreshCw,
  XCircle,
  CheckCircle2,
  AlertTriangle,
  Film,
  Calendar,
  FileText,
  Sliders,
  LogOut,
} from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import type { BrandConfig } from '@/lib/branding';

interface AdminStatus {
  configured: boolean;
  viaEnv: boolean;
  authenticated: boolean;
  adminEmail: string | null;
}

interface AdminOverview {
  admin: { email: string; role: string };
  brand: BrandConfig;
  series: Array<{
    id: string;
    slug: string;
    title: string;
    format: string;
    genre: string;
    kicker: string | null;
    tagline: string;
    synopsis: string;
    featured_rank: number;
    is_hero: number;
    status: string;
    published_version: number;
    required_tier: string;
    image_url: string | null;
    available_until: string | null;
    territory: string | null;
  }>;
  episodes: Array<{
    id: string;
    series_id: string;
    series_title: string;
    series_slug: string;
    season_number: number;
    episode_number: number;
    title: string;
    synopsis: string;
    duration_seconds: number;
    status: string;
  }>;
  revisions: Array<{
    id: string;
    series_id: string;
    series_title: string;
    version: number;
    editor_email: string;
    note: string;
    is_published: number;
    created_at: string;
  }>;
  jobs: Array<{
    id: string;
    episode_id: string;
    episode_title: string;
    series_title: string;
    stage: string;
    status: string;
    progress_pct: number;
    attempts: number;
    error_json: string | null;
    log_summary: string | null;
    filename: string | null;
    width: number | null;
    height: number | null;
    codec_video: string | null;
    codec_audio: string | null;
    updated_at: string;
  }>;
  channels: Array<{ id: string; slug: string; name: string }>;
  auditLogs: Array<{
    id: string;
    actor_email: string;
    action: string;
    entity_type: string;
    entity_id: string;
    detail: string;
    created_at: string;
  }>;
}

export function AdminClient({
  brand,
  profile,
  profiles,
  initialStatus,
}: {
  brand: BrandConfig;
  profile: ProfileSummary;
  profiles: ProfileSummary[];
  initialStatus: AdminStatus;
}) {
  const [status, setStatus] = useState<AdminStatus>(initialStatus);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'programmes' | 'pipeline' | 'schedules' | 'branding' | 'audit'>('programmes');

  // Auth forms
  const [authEmail, setAuthEmail] = useState('studio-admin@fourstream.demo');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Programme editor state
  const [editId, setEditId] = useState<string>('');
  const [progTitle, setProgTitle] = useState('');
  const [progGenre, setProgGenre] = useState('Drama');
  const [progTagline, setProgTagline] = useState('');
  const [progSynopsis, setProgSynopsis] = useState('');
  const [progStatus, setProgStatus] = useState<'draft' | 'published' | 'withdrawn'>('published');
  const [progRank, setProgRank] = useState(15);
  const [progAvailUntil, setProgAvailUntil] = useState('');
  const [progTerritory, setProgTerritory] = useState('GB');
  const [progNote, setProgNote] = useState('');

  // Episode + Media Upload state
  const [epSeriesId, setEpSeriesId] = useState('ser-out-of-hours');
  const [epTitle, setEpTitle] = useState('');
  const [epSynopsis, setEpSynopsis] = useState('');
  const [uploadEpisodeId, setUploadEpisodeId] = useState('ep-ooh-s1e1');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [captionEpId, setCaptionEpId] = useState('ep-ooh-s1e1');
  const [captionVtt, setCaptionVtt] = useState('WEBVTT\n\n1\n00:00:00.200 --> 00:00:04.500\n[Updated studio captions verified]\n');

  // Schedule form
  const [schChannelId, setSchChannelId] = useState('ch-4-demo');
  const [schTitle, setSchTitle] = useState('');
  const [schGenre, setSchGenre] = useState('Drama');
  const [schStart, setSchStart] = useState(() => new Date().toISOString().slice(0, 16));
  const [schEnd, setSchEnd] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));

  // Branding form
  const [bName, setBName] = useState(brand.brandName);
  const [bMark, setBMark] = useState(brand.shortMark);
  const [bMyList, setBMyList] = useState(brand.myListLabel);
  const [bFooter, setBFooter] = useState(brand.footerNotice);

  const loadOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    if (res.ok) {
      const json = (await res.json()) as AdminOverview;
      setOverview(json);
      if (json.episodes.length > 0 && !json.episodes.some((e) => e.id === uploadEpisodeId)) {
        setUploadEpisodeId(json.episodes[0].id);
      }
    }
  }, [uploadEpisodeId]);

  useEffect(() => {
    if (!status.authenticated) return;
    let active = true;
    fetch('/api/admin/overview', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: AdminOverview | null) => {
        if (!active || !json) return;
        setOverview(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [status.authenticated]);

  // Auto-poll when any media job is queued or running
  useEffect(() => {
    if (!overview) return;
    const hasRunning = overview.jobs.some((j) => j.status === 'queued' || j.status === 'running');
    if (!hasRunning) return;
    const timer = setInterval(() => {
      void loadOverview();
    }, 1500);
    return () => clearInterval(timer);
  }, [overview, loadOverview]);

  async function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ email: authEmail, passcode }),
    });
    const d = await res.json();
    if (!res.ok) {
      setAuthError(d.error || 'Could not claim admin setup');
      return;
    }
    setStatus({ configured: true, viaEnv: false, authenticated: true, adminEmail: d.adminEmail });
    setPasscode('');
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ email: authEmail, passcode }),
    });
    const d = await res.json();
    if (!res.ok) {
      setAuthError(d.error || 'Invalid credentials');
      return;
    }
    setStatus((s) => ({ ...s, authenticated: true, adminEmail: d.adminEmail }));
    setPasscode('');
  }

  async function handleAdminLogout() {
    await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ logout: true }),
    });
    setStatus((s) => ({ ...s, authenticated: false }));
    setOverview(null);
  }

  function selectProgrammeForEdit(s: AdminOverview['series'][0]) {
    setEditId(s.id);
    setProgTitle(s.title);
    setProgGenre(s.genre);
    setProgTagline(s.tagline);
    setProgSynopsis(s.synopsis);
    setProgStatus((s.status as 'draft' | 'published' | 'withdrawn') || 'published');
    setProgRank(s.featured_rank);
    setProgAvailUntil(s.available_until ? s.available_until.slice(0, 16) : '');
    setProgTerritory(s.territory || 'GB');
    setProgNote('');
  }

  async function saveProgramme(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const res = await fetch('/api/admin/programmes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        id: editId || undefined,
        title: progTitle,
        genre: progGenre,
        tagline: progTagline,
        synopsis: progSynopsis,
        status: progStatus,
        featured_rank: progRank,
        available_until: progAvailUntil ? new Date(progAvailUntil).toISOString() : null,
        territory: progTerritory,
        note: progNote,
      }),
    });
    if (res.ok) {
      setNotice('Programme revision saved.');
      setEditId('');
      setProgTitle('');
      setProgTagline('');
      setProgSynopsis('');
      await loadOverview();
    }
  }

  async function quickToggleStatus(s: AdminOverview['series'][0], nextStatus: 'published' | 'withdrawn') {
    await fetch('/api/admin/programmes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        id: s.id,
        title: s.title,
        genre: s.genre,
        tagline: s.tagline,
        synopsis: s.synopsis,
        status: nextStatus,
        note: nextStatus === 'withdrawn' ? 'Withdrawn by Studio Admin' : 'Published by Studio Admin',
      }),
    });
    setNotice(`${s.title} marked ${nextStatus}.`);
    await loadOverview();
  }

  async function createEpisode(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ series_id: epSeriesId, title: epTitle, synopsis: epSynopsis }),
    });
    const d = await res.json();
    if (res.ok) {
      setEpTitle('');
      setEpSynopsis('');
      setUploadEpisodeId(d.id);
      setNotice(`Created episode "${epTitle}". Now upload media or run sample FFmpeg pipeline.`);
      await loadOverview();
    }
  }

  async function reorderEpisode(episodeId: string, episodeNumber: number) {
    await fetch('/api/admin/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ action: 'reorder', episode_id: episodeId, episode_number: episodeNumber }),
    });
    await loadOverview();
  }

  async function handleFileUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadFile) return;
    const form = new FormData();
    form.append('episodeId', uploadEpisodeId);
    form.append('file', uploadFile);
    const res = await fetch('/api/admin/media/upload', {
      method: 'POST',
      headers: { 'X-Requested-With': 'FourStreamApp' },
      body: form,
    });
    const d = await res.json();
    if (res.ok) {
      setNotice(`Uploaded ${uploadFile.name}. FFmpeg pipeline job ${d.jobId} running.`);
      setUploadFile(null);
      await loadOverview();
    } else {
      setNotice(d.error || 'Upload rejected');
    }
  }

  async function triggerSamplePipeline(simulateBrokenAudio: boolean) {
    const res = await fetch('/api/admin/media/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ episodeId: uploadEpisodeId, simulateBrokenAudio }),
    });
    const d = await res.json();
    if (res.ok) {
      setNotice(`Started FFmpeg job ${d.jobId} (${simulateBrokenAudio ? 'missing-audio validation test' : 'full HLS transcode'}).`);
      await loadOverview();
    }
  }

  async function jobAction(jobId: string, action: 'retry' | 'cancel' | 'repair_and_retry') {
    await fetch(`/api/admin/jobs/${jobId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ action }),
    });
    await loadOverview();
  }

  async function saveCaptions(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        action: 'attach_caption',
        episode_id: captionEpId,
        caption_vtt: captionVtt,
      }),
    });
    if (res.ok) {
      setNotice('WebVTT caption track saved and attached.');
    }
  }

  async function addScheduleSlot(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/schedules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        channel_id: schChannelId,
        title: schTitle,
        genre: schGenre,
        starts_at_utc: new Date(schStart).toISOString(),
        ends_at_utc: new Date(schEnd).toISOString(),
      }),
    });
    if (res.ok) {
      setSchTitle('');
      setNotice('UTC schedule slot added.');
      await loadOverview();
    }
  }

  async function saveBranding(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/branding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        brandName: bName,
        shortMark: bMark,
        myListLabel: bMyList,
        footerNotice: bFooter,
      }),
    });
    if (res.ok) {
      setNotice('Configurable branding saved. Reload to view updated header/footer.');
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header brand={brand} activeProfile={profile} profiles={profiles} />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="border-b border-[#414141] pb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 bg-[#c59af2] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
              <Shield className="h-4 w-4" />
              INDEPENDENT STUDIO ADMINISTRATION
            </span>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
              CATALOGUE, PIPELINE &amp; SCHEDULING
            </h1>
            <p className="mt-1 text-xs text-[#bdbdbd]">
              Prototype content administration for fictional programmes and authorised demonstration media.
            </p>
          </div>
          {status.authenticated && (
            <button
              type="button"
              onClick={handleAdminLogout}
              className="inline-flex items-center gap-2 border border-[#414141] px-4 py-2 text-xs font-bold uppercase hover:border-[#c8ff00]"
            >
              <LogOut className="h-4 w-4" />
              Lock Studio Admin
            </button>
          )}
        </div>

        {/* Auth / First-run Claim Gate */}
        {!status.authenticated ? (
          <div className="mx-auto max-w-lg border border-[#414141] bg-[#151515] p-6 sm:p-8 space-y-5">
            {!status.configured ? (
              <>
                <span className="inline-block bg-[#c8ff00] px-2.5 py-1 font-display text-xs font-extrabold uppercase text-black">
                  FIRST-RUN ADMIN SETUP
                </span>
                <h2 className="font-display text-3xl font-extrabold uppercase text-white">
                  Claim Studio Admin Passcode
                </h2>
                <p className="text-sm text-[#bdbdbd]">
                  No <code className="text-white">ADMIN_PASSCODE</code> environment variable or admin account is configured yet.
                  Set your initial Studio Admin passcode below; it will be hashed with <code className="text-white">scrypt</code> and locked immediately.
                </p>
                {authError && <div className="border border-red-500 bg-black/60 p-3 text-xs text-red-300">{authError}</div>}
                <form onSubmit={handleClaim} className="space-y-3">
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="Admin email"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Choose admin passcode (min 8 chars)"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#c8ff00] py-3 font-display text-base font-extrabold uppercase text-black hover:bg-[#b2e600]"
                  >
                    Claim &amp; Enter Studio Admin
                  </button>
                </form>
              </>
            ) : (
              <>
                <h2 className="font-display text-3xl font-extrabold uppercase text-white">
                  Studio Admin Sign-In
                </h2>
                <p className="text-sm text-[#bdbdbd]">
                  {status.viaEnv
                    ? 'Enter the ADMIN_PASSCODE configured in environment settings.'
                    : `Sign in with the claimed admin passcode for ${status.adminEmail}.`}
                </p>
                {authError && <div className="border border-red-500 bg-black/60 p-3 text-xs text-red-300">{authError}</div>}
                <form onSubmit={handleAdminLogin} className="space-y-3">
                  {!status.viaEnv && (
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="Admin email"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white"
                    />
                  )}
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Admin passcode"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2.5 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#c8ff00] py-3 font-display text-base font-extrabold uppercase text-black hover:bg-[#b2e600]"
                  >
                    Sign In to Studio
                  </button>
                </form>
              </>
            )}
          </div>
        ) : (
          /* Authenticated Admin Workspace */
          <div className="space-y-6">
            {notice && <div className="border border-[#c8ff00] bg-[#151515] px-4 py-3 text-sm text-[#c8ff00]">{notice}</div>}

            <div className="flex flex-wrap gap-2 border-b border-[#414141] pb-3">
              {[
                { id: 'programmes', label: 'Programmes & Revisions', icon: Film },
                { id: 'pipeline', label: 'Uploads & FFmpeg Pipeline', icon: Upload },
                { id: 'schedules', label: 'Live UTC Schedules', icon: Calendar },
                { id: 'branding', label: 'Brand Config', icon: Sliders },
                { id: 'audit', label: 'Audit History', icon: FileText },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id as typeof tab)}
                    className={`inline-flex items-center gap-2 px-4 py-2 font-display text-sm font-bold uppercase border ${
                      active
                        ? 'bg-[#c8ff00] border-[#c8ff00] text-black'
                        : 'bg-[#151515] border-[#414141] text-white hover:border-[#c8ff00]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {overview && tab === 'programmes' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 border border-[#414141] bg-[#151515] p-5 space-y-4">
                  <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                    {editId ? 'Edit Programme (New Revision)' : 'Create Programme'}
                  </h2>
                  <form onSubmit={saveProgramme} className="space-y-3 text-sm">
                    <input
                      type="text"
                      required
                      value={progTitle}
                      onChange={(e) => setProgTitle(e.target.value)}
                      placeholder="Programme title"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <select
                        value={progGenre}
                        onChange={(e) => setProgGenre(e.target.value)}
                        className="bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                      >
                        {['Drama', 'Comedy', 'Documentaries', 'Reality', 'Film'].map((g) => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                      <select
                        value={progStatus}
                        onChange={(e) => setProgStatus(e.target.value as 'draft' | 'published' | 'withdrawn')}
                        className="bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                      >
                        <option value="published">Published</option>
                        <option value="draft">Draft</option>
                        <option value="withdrawn">Withdrawn</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={progTagline}
                      onChange={(e) => setProgTagline(e.target.value)}
                      placeholder="Short editorial tagline"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <textarea
                      rows={3}
                      value={progSynopsis}
                      onChange={(e) => setProgSynopsis(e.target.value)}
                      placeholder="Synopsis"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#bdbdbd] mb-1">Homepage rank</label>
                        <input
                          type="number"
                          value={progRank}
                          onChange={(e) => setProgRank(Number(e.target.value))}
                          className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#bdbdbd] mb-1">Territory</label>
                        <input
                          type="text"
                          value={progTerritory}
                          onChange={(e) => setProgTerritory(e.target.value)}
                          className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#bdbdbd] mb-1">Availability expires (UTC optional)</label>
                      <input
                        type="datetime-local"
                        value={progAvailUntil}
                        onChange={(e) => setProgAvailUntil(e.target.value)}
                        className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                      />
                    </div>
                    <input
                      type="text"
                      value={progNote}
                      onChange={(e) => setProgNote(e.target.value)}
                      placeholder="Revision note (e.g. Updated availability window)"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        className="flex-1 bg-[#c8ff00] py-2.5 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
                      >
                        {editId ? 'Save New Revision' : 'Create Programme'}
                      </button>
                      {editId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditId('');
                            setProgTitle('');
                          }}
                          className="border border-[#414141] px-4 py-2 text-xs uppercase text-[#bdbdbd]"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </form>
                </div>

                <div className="lg:col-span-7 space-y-5">
                  <div className="border border-[#414141] bg-[#151515] divide-y divide-[#2a2a2a]">
                    <div className="p-4 flex items-center justify-between">
                      <h3 className="font-display text-2xl font-extrabold uppercase text-white">
                        Catalogue ({overview.series.length})
                      </h3>
                    </div>
                    {overview.series.map((s) => (
                      <div key={s.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs tabular-nums">
                            <span className="font-bold text-white">{s.title}</span>
                            <span className="text-[#bdbdbd]">· {s.genre} · v{s.published_version}</span>
                            <span
                              className={`px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                s.status === 'published'
                                  ? 'bg-[#c8ff00] text-black'
                                  : 'bg-[#232323] text-amber-300'
                              }`}
                            >
                              {s.status}
                            </span>
                          </div>
                          <p className="text-xs text-[#bdbdbd] mt-0.5">{s.tagline}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => selectProgrammeForEdit(s)}
                            className="border border-[#414141] px-3 py-1.5 text-xs font-semibold hover:border-[#c8ff00]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => quickToggleStatus(s, s.status === 'published' ? 'withdrawn' : 'published')}
                            className="border border-[#414141] px-3 py-1.5 text-xs font-semibold hover:border-[#c8ff00]"
                          >
                            {s.status === 'published' ? 'Withdraw' : 'Publish'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Revision History */}
                  <div className="border border-[#414141] bg-[#151515] p-4 space-y-2">
                    <h3 className="font-display text-xl font-bold uppercase text-white">
                      Recent Editorial Revisions
                    </h3>
                    <div className="space-y-1.5 text-xs">
                      {overview.revisions.slice(0, 8).map((r) => (
                        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2a2a2a] pb-1.5">
                          <div>
                            <span className="font-semibold text-white">{r.series_title}</span>{' '}
                            <span className="font-mono-tabular text-[#c8ff00]">v{r.version}</span>{' '}
                            {r.is_published === 1 && (
                              <span className="bg-[#c8ff00] text-black px-1.5 py-0.5 text-[10px] font-bold uppercase">
                                PUBLISHED
                              </span>
                            )}{' '}
                            <span className="text-[#bdbdbd]">— {r.note}</span>
                          </div>
                          <span className="font-mono-tabular text-[#bdbdbd]">{r.created_at.slice(0, 16)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {overview && tab === 'pipeline' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Create episode + Upload / FFmpeg trigger */}
                <div className="lg:col-span-5 space-y-6">
                  <form onSubmit={createEpisode} className="border border-[#414141] bg-[#151515] p-5 space-y-3 text-sm">
                    <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                      1. Create Episode
                    </h2>
                    <select
                      value={epSeriesId}
                      onChange={(e) => setEpSeriesId(e.target.value)}
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    >
                      {overview.series.map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={epTitle}
                      onChange={(e) => setEpTitle(e.target.value)}
                      placeholder="New episode title"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <input
                      type="text"
                      value={epSynopsis}
                      onChange={(e) => setEpSynopsis(e.target.value)}
                      placeholder="Episode synopsis"
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    />
                    <button
                      type="submit"
                      className="w-full bg-[#c8ff00] py-2 font-display text-sm font-extrabold uppercase text-black"
                    >
                      Create Draft Episode
                    </button>
                  </form>

                  <div className="border border-[#414141] bg-[#151515] p-5 space-y-4 text-sm">
                    <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                      2. Upload Master &amp; Transcode
                    </h2>
                    <select
                      value={uploadEpisodeId}
                      onChange={(e) => setUploadEpisodeId(e.target.value)}
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    >
                      {overview.episodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.series_title} · E{ep.episode_number}: {ep.title} ({ep.status})
                        </option>
                      ))}
                    </select>

                    <form onSubmit={handleFileUpload} className="space-y-3">
                      <input
                        type="file"
                        accept=".mp4,.mov,.webm"
                        onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                        className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-xs text-[#bdbdbd]"
                      />
                      <button
                        type="submit"
                        disabled={!uploadFile}
                        className="w-full border border-[#c8ff00] bg-[#050505] py-2 font-display text-sm font-bold uppercase text-[#c8ff00] disabled:opacity-40 hover:bg-[#c8ff00] hover:text-black"
                      >
                        Upload File &amp; Run FFmpeg Pipeline
                      </button>
                    </form>

                    <div className="border-t border-[#2a2a2a] pt-3 space-y-2">
                      <p className="text-xs text-[#bdbdbd]">Or generate a raw sample MP4 directly on the server:</p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => triggerSamplePipeline(false)}
                          className="bg-[#c8ff00] py-2 px-3 font-display text-xs font-extrabold uppercase text-black hover:bg-[#b2e600]"
                        >
                          Run Valid Sample
                        </button>
                        <button
                          type="button"
                          onClick={() => triggerSamplePipeline(true)}
                          className="border border-amber-400 py-2 px-3 font-display text-xs font-bold uppercase text-amber-300 hover:bg-amber-400/10"
                        >
                          Test Silent Failure
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Captions editor */}
                  <form onSubmit={saveCaptions} className="border border-[#414141] bg-[#151515] p-5 space-y-3 text-sm">
                    <h2 className="font-display text-xl font-bold uppercase text-white">
                      3. Attach WebVTT Captions
                    </h2>
                    <select
                      value={captionEpId}
                      onChange={(e) => setCaptionEpId(e.target.value)}
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                    >
                      {overview.episodes.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.series_title} · E{ep.episode_number}: {ep.title}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={4}
                      value={captionVtt}
                      onChange={(e) => setCaptionVtt(e.target.value)}
                      className="w-full bg-[#050505] border border-[#414141] px-3 py-2 font-mono-tabular text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="border border-white px-4 py-2 font-display text-xs font-bold uppercase hover:border-[#c8ff00]"
                    >
                      Save WebVTT Track
                    </button>
                  </form>
                </div>

                {/* Jobs Monitor + Episode Ordering */}
                <div className="lg:col-span-7 space-y-6">
                  <div className="border border-[#414141] bg-[#151515] p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                        Processing Jobs ({overview.jobs.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => void loadOverview()}
                        className="inline-flex items-center gap-1.5 border border-[#414141] px-3 py-1.5 text-xs hover:border-[#c8ff00]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh
                      </button>
                    </div>

                    <div className="space-y-3">
                      {overview.jobs.map((job) => (
                        <div key={job.id} className="border border-[#2a2a2a] bg-[#050505] p-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-sm text-white">
                                {job.series_title} · {job.episode_title}
                              </span>
                              <span className="ml-2 font-mono-tabular text-xs text-[#bdbdbd]">
                                Stage: {job.stage} ({job.progress_pct}%) · Attempt #{job.attempts}
                              </span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold uppercase ${
                                job.status === 'completed'
                                  ? 'bg-[#c8ff00] text-black'
                                  : job.status === 'failed'
                                    ? 'bg-red-500/20 border border-red-500 text-red-300'
                                    : 'bg-[#c59af2] text-black'
                              }`}
                            >
                              {job.status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                              {job.status === 'failed' && <AlertTriangle className="h-3 w-3" />}
                              {job.status}
                            </span>
                          </div>

                          <div className="h-1.5 w-full bg-[#232323]">
                            <div className="h-full bg-[#c8ff00]" style={{ width: `${job.progress_pct}%` }} />
                          </div>

                          {job.width && (
                            <p className="font-mono-tabular text-[11px] text-[#bdbdbd]">
                              ffprobe: {job.width}x{job.height} · video={job.codec_video} · audio={job.codec_audio || 'none'}
                            </p>
                          )}
                          {job.log_summary && <p className="text-xs text-[#bdbdbd]">{job.log_summary}</p>}
                          {job.error_json && (
                            <pre className="bg-[#151515] border border-red-500/40 p-2.5 text-[11px] text-red-200 overflow-x-auto font-mono-tabular">
                              {job.error_json}
                            </pre>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {(job.status === 'queued' || job.status === 'running') && (
                              <button
                                type="button"
                                onClick={() => jobAction(job.id, 'cancel')}
                                className="inline-flex items-center gap-1 border border-red-400 px-3 py-1 text-xs text-red-300"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Cancel
                              </button>
                            )}
                            {job.status === 'failed' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => jobAction(job.id, 'retry')}
                                  className="border border-[#414141] px-3 py-1 text-xs text-white hover:border-[#c8ff00]"
                                >
                                  Retry As-Is
                                </button>
                                <button
                                  type="button"
                                  onClick={() => jobAction(job.id, 'repair_and_retry')}
                                  className="bg-[#c8ff00] px-3 py-1 text-xs font-bold uppercase text-black"
                                >
                                  Attach Valid Audio &amp; Retry
                                </button>
                              </>
                            )}
                            {job.status === 'completed' && (
                              <Link
                                href={`/watch/${job.episode_id}`}
                                className="text-xs font-bold uppercase text-[#c8ff00] hover:underline"
                              >
                                Watch Published Episode →
                              </Link>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Episode Ordering */}
                  <div className="border border-[#414141] bg-[#151515] p-5 space-y-3">
                    <h3 className="font-display text-xl font-bold uppercase text-white">
                      Episode Ordering
                    </h3>
                    <div className="divide-y divide-[#2a2a2a] text-xs">
                      {overview.episodes.slice(0, 10).map((ep) => (
                        <div key={ep.id} className="py-2 flex items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-white">{ep.series_title}</span> · E{ep.episode_number}: {ep.title}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => reorderEpisode(ep.id, Math.max(1, ep.episode_number - 1))}
                              className="border border-[#414141] px-2 py-0.5 hover:border-[#c8ff00]"
                            >
                              Move Up
                            </button>
                            <button
                              type="button"
                              onClick={() => reorderEpisode(ep.id, ep.episode_number + 1)}
                              className="border border-[#414141] px-2 py-0.5 hover:border-[#c8ff00]"
                            >
                              Move Down
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {overview && tab === 'schedules' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <form onSubmit={addScheduleSlot} className="lg:col-span-5 border border-[#414141] bg-[#151515] p-5 space-y-3 text-sm">
                  <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                    Add UTC Live Schedule Slot
                  </h2>
                  <select
                    value={schChannelId}
                    onChange={(e) => setSchChannelId(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  >
                    {overview.channels.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={schTitle}
                    onChange={(e) => setSchTitle(e.target.value)}
                    placeholder="Slot programme title"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                  <input
                    type="text"
                    value={schGenre}
                    onChange={(e) => setSchGenre(e.target.value)}
                    placeholder="Genre"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                  <label className="block text-xs text-[#bdbdbd]">Starts (UTC)</label>
                  <input
                    type="datetime-local"
                    required
                    value={schStart}
                    onChange={(e) => setSchStart(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                  <label className="block text-xs text-[#bdbdbd]">Ends (UTC)</label>
                  <input
                    type="datetime-local"
                    required
                    value={schEnd}
                    onChange={(e) => setSchEnd(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#c8ff00] py-2.5 font-display text-sm font-extrabold uppercase text-black"
                  >
                    Publish UTC Slot
                  </button>
                </form>

                <div className="lg:col-span-7 border border-[#414141] bg-[#151515] p-5 space-y-3">
                  <h3 className="font-display text-2xl font-extrabold uppercase text-white">
                    Live Demo Channels
                  </h3>
                  <p className="text-xs text-[#bdbdbd]">
                    All broadcast instants are stored in UTC and converted in the browser using IANA timezone rules (including UK GMT/BST transitions).
                  </p>
                  <Link
                    href="/live"
                    className="inline-block bg-[#c8ff00] px-4 py-2 font-display text-sm font-bold uppercase text-black"
                  >
                    Open Live TV Guide →
                  </Link>
                </div>
              </div>
            )}

            {overview && tab === 'branding' && (
              <form onSubmit={saveBranding} className="max-w-xl border border-[#414141] bg-[#151515] p-6 space-y-4 text-sm">
                <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                  Configurable Brand Identity
                </h2>
                <div>
                  <label className="block text-xs text-[#bdbdbd] mb-1">Channel / Service Name</label>
                  <input
                    type="text"
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#bdbdbd] mb-1">Short Mark (&quot;4&quot; renders modular block mark)</label>
                  <input
                    type="text"
                    value={bMark}
                    onChange={(e) => setBMark(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#bdbdbd] mb-1">Watchlist Label</label>
                  <input
                    type="text"
                    value={bMyList}
                    onChange={(e) => setBMyList(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#bdbdbd] mb-1">Independent Concept Footer</label>
                  <input
                    type="text"
                    value={bFooter}
                    onChange={(e) => setBFooter(e.target.value)}
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="bg-[#c8ff00] px-5 py-2.5 font-display text-sm font-extrabold uppercase text-black"
                >
                  Save Branding Config
                </button>
              </form>
            )}

            {overview && tab === 'audit' && (
              <div className="border border-[#414141] bg-[#151515] p-5 space-y-3">
                <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                  Admin Roles &amp; Audit History
                </h2>
                <div className="divide-y divide-[#2a2a2a] text-xs">
                  {overview.auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="bg-[#232323] border border-[#414141] px-1.5 py-0.5 font-mono-tabular text-[#c8ff00] mr-2">
                          {log.action}
                        </span>
                        <span className="font-semibold text-white">{log.actor_email}</span>{' '}
                        <span className="text-[#bdbdbd]">— {log.detail}</span>
                      </div>
                      <span className="font-mono-tabular text-[#bdbdbd] shrink-0">{log.created_at}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <Footer brand={brand} />
    </div>
  );
}
