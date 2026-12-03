'use client';

import React, { useState } from 'react';
import { Check, UserPlus, CreditCard, ShieldCheck, KeyRound, LogOut } from 'lucide-react';
import { Header, type ProfileSummary } from './Header';
import { Footer } from './Footer';
import type { BrandConfig } from '@/lib/branding';

interface AccountClientProps {
  brand: BrandConfig;
  initialUser: { id: string; email: string; name: string; role: string; subscription_tier: string };
  initialProfile: ProfileSummary & { personalisation_enabled: number; captions_default: number; timezone: string };
  initialProfiles: Array<ProfileSummary & { personalisation_enabled: number; captions_default: number; timezone: string }>;
  initialIsAuthUser: boolean;
  initialPaymentEvents: Array<{
    id: string;
    idempotency_key: string;
    event_type: string;
    plan_tier: string;
    amount_pence: number;
    status: string;
    created_at: string;
  }>;
}

export function AccountClient({
  brand,
  initialUser,
  initialProfile,
  initialProfiles,
  initialIsAuthUser,
  initialPaymentEvents,
}: AccountClientProps) {
  const [user, setUser] = useState(initialUser);
  const [profile, setProfile] = useState(initialProfile);
  const [profiles, setProfiles] = useState(initialProfiles);
  const [isAuthUser, setIsAuthUser] = useState(initialIsAuthUser);
  const [paymentEvents, setPaymentEvents] = useState(initialPaymentEvents);

  const [authTab, setAuthTab] = useState<'signin' | 'register' | 'recover'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [sandboxCodeHint, setSandboxCodeHint] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileMaturity, setNewProfileMaturity] = useState(18);
  const [newProfileTone, setNewProfileTone] = useState('#c8ff00');

  async function refreshMe() {
    const res = await fetch('/api/auth/me', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setUser(data.user);
    setProfile(data.profile);
    setProfiles(data.profiles);
    setIsAuthUser(data.isAuthenticatedUser);
    setPaymentEvents(data.paymentEvents ?? []);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ email, password }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErrorMsg(d.error || 'Sign-in failed');
      return;
    }
    setStatusMsg('Signed in.');
    await refreshMe();
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ email, name, password }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErrorMsg(d.error || 'Registration failed');
      return;
    }
    setStatusMsg('Account created and signed in.');
    await refreshMe();
  }

  async function handleRecoveryRequest() {
    setErrorMsg(null);
    const res = await fetch('/api/auth/recover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ action: 'request', email }),
    });
    const d = await res.json();
    setStatusMsg(d.message);
    if (d.sandboxRecoveryCode) setSandboxCodeHint(d.sandboxRecoveryCode);
  }

  async function handleRecoveryConfirm(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch('/api/auth/recover', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ action: 'confirm', resetToken: recoveryCode, newPassword: password }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErrorMsg(d.error || 'Reset failed');
      return;
    }
    setStatusMsg(d.message);
    setAuthTab('signin');
  }

  async function handleSignOut() {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'FourStreamApp' },
    });
    setStatusMsg('Signed out (returned to default demo household).');
    await refreshMe();
  }

  async function switchProfile(profileId: string) {
    await fetch('/api/profiles/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ profileId }),
    });
    setStatusMsg('Active profile updated.');
    await refreshMe();
  }

  async function createProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        action: 'create',
        name: newProfileName,
        maturity_limit: newProfileMaturity,
        avatar_tone: newProfileTone,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setErrorMsg(d.error || 'Could not create profile');
      return;
    }
    setNewProfileName('');
    setStatusMsg('Profile created.');
    await refreshMe();
  }

  async function updatePrefs(patch: Partial<{ personalisation_enabled: boolean; captions_default: boolean; timezone: string }>) {
    await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({
        action: 'update_preferences',
        personalisation_enabled: patch.personalisation_enabled ?? Boolean(profile.personalisation_enabled),
        captions_default: patch.captions_default ?? Boolean(profile.captions_default),
        timezone: patch.timezone ?? profile.timezone,
      }),
    });
    setStatusMsg('Profile preferences saved.');
    await refreshMe();
  }

  async function checkoutTier(planTier: 'free' | 'plus') {
    const idempotencyKey = `checkout-${user.id}-${planTier}-${Date.now()}`;
    const res = await fetch('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FourStreamApp' },
      body: JSON.stringify({ planTier, idempotencyKey }),
    });
    if (res.ok) {
      setStatusMsg(planTier === 'plus' ? '4+ Ad-Free Simulator activated.' : 'Reverted to Free with Test Adverts.');
      await refreshMe();
    }
  }

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <Header
        brand={brand}
        activeProfile={profile}
        profiles={profiles}
        onProfileSwitched={() => {
          void refreshMe();
        }}
      />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="border-b border-[#414141] pb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-block bg-[#c59af2] px-3 py-1 font-display text-sm font-extrabold uppercase text-black">
              ACCOUNTS, PROFILES &amp; 4+
            </span>
            <h1 className="mt-3 font-display text-4xl sm:text-5xl font-extrabold uppercase tracking-tight text-white">
              {user.name.toUpperCase()}
            </h1>
            <p className="mt-1 text-xs text-[#bdbdbd]">
              {user.email} · {isAuthUser ? 'Authenticated Session' : 'Active Demo Household'} · Tier:{' '}
              <span className="text-[#c8ff00] font-bold uppercase">{user.subscription_tier === 'plus' ? '4+ Ad-Free' : 'Free (Test Ads)'}</span>
            </p>
          </div>
          {isAuthUser && (
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 border border-[#414141] px-4 py-2 text-xs font-bold uppercase hover:border-[#c8ff00]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          )}
        </div>

        {statusMsg && <div className="border border-[#c8ff00] bg-[#151515] px-4 py-3 text-sm text-[#c8ff00]">{statusMsg}</div>}
        {errorMsg && <div className="border border-red-500 bg-[#151515] px-4 py-3 text-sm text-red-300">{errorMsg}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Profiles & Isolation */}
          <section className="lg:col-span-7 border border-[#414141] bg-[#151515] p-6 space-y-6">
            <h2 className="font-display text-3xl font-extrabold uppercase text-white">
              Viewer Profiles (Isolated Watchlists &amp; History)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {profiles.map((p) => {
                const active = p.id === profile.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => switchProfile(p.id)}
                    className={`border p-4 text-left transition-colors ${
                      active ? 'border-[#c8ff00] bg-[#232323]' : 'border-[#414141] bg-[#050505] hover:border-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-block h-4 w-4" style={{ backgroundColor: p.avatar_tone }} />
                      {active && <Check className="h-4 w-4 text-[#c8ff00]" />}
                    </div>
                    <div className="mt-3 font-display text-2xl font-bold uppercase text-white">{p.name}</div>
                    <div className="text-xs text-[#bdbdbd]">
                      Guidance limit: {p.maturity_limit === 18 ? 'All (18+)' : `${p.maturity_limit}+`}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Profile Preferences */}
            <div className="border-t border-[#2a2a2a] pt-5 space-y-3">
              <h3 className="font-display text-xl font-bold uppercase text-white">
                {profile.name}&apos;s Preferences
              </h3>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(profile.personalisation_enabled)}
                    onChange={(e) => void updatePrefs({ personalisation_enabled: e.target.checked })}
                    className="accent-[#c8ff00]"
                  />
                  <span>Personalised recommendations</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(profile.captions_default)}
                    onChange={(e) => void updatePrefs({ captions_default: e.target.checked })}
                    className="accent-[#c8ff00]"
                  />
                  <span>Captions on by default</span>
                </label>
              </div>
            </div>

            {/* Create New Profile */}
            <form onSubmit={createProfile} className="border-t border-[#2a2a2a] pt-5 space-y-3">
              <h3 className="font-display text-xl font-bold uppercase text-white flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[#c8ff00]" />
                <span>Add Profile</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="Profile name"
                  className="bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                />
                <select
                  value={newProfileMaturity}
                  onChange={(e) => setNewProfileMaturity(Number(e.target.value))}
                  className="bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                >
                  <option value={18}>18+ (All content)</option>
                  <option value={15}>15+ Guidance</option>
                  <option value={12}>12+ Youth</option>
                </select>
                <select
                  value={newProfileTone}
                  onChange={(e) => setNewProfileTone(e.target.value)}
                  className="bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                >
                  <option value="#c8ff00">Acid Green</option>
                  <option value="#c59af2">Editorial Lilac</option>
                  <option value="#38bdf8">Broadcast Blue</option>
                  <option value="#fb923c">Amber</option>
                </select>
              </div>
              <button
                type="submit"
                className="bg-[#c8ff00] px-4 py-2 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
              >
                Create Profile
              </button>
            </form>
          </section>

          {/* Auth + Subscription Simulator */}
          <div className="lg:col-span-5 space-y-6">
            {/* Subscription Simulator */}
            <section className="border border-[#414141] bg-[#151515] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-[#c8ff00]" />
                <h2 className="font-display text-2xl font-extrabold uppercase text-white">
                  4+ Subscription &amp; Ad Simulator
                </h2>
              </div>
              <p className="text-xs text-[#bdbdbd]">
                Local idempotent payment sandbox. Switching tiers separates payment records from playback access tokens.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => checkoutTier('free')}
                  className={`border p-3 text-left ${
                    user.subscription_tier === 'free' ? 'border-[#c8ff00] bg-[#232323]' : 'border-[#414141] bg-[#050505]'
                  }`}
                >
                  <div className="font-display text-lg font-bold uppercase text-white">Free Tier</div>
                  <div className="text-xs text-[#bdbdbd]">Includes Test Adverts</div>
                </button>
                <button
                  type="button"
                  onClick={() => checkoutTier('plus')}
                  className={`border p-3 text-left ${
                    user.subscription_tier === 'plus' ? 'border-[#c8ff00] bg-[#232323]' : 'border-[#414141] bg-[#050505]'
                  }`}
                >
                  <div className="font-display text-lg font-bold uppercase text-[#c8ff00]">4+ Sandbox (£4.99/mo)</div>
                  <div className="text-xs text-[#bdbdbd]">Ad-free + Midnight Ferry</div>
                </button>
              </div>

              {paymentEvents.length > 0 && (
                <div className="border-t border-[#2a2a2a] pt-3 space-y-1 text-[11px] font-mono-tabular text-[#bdbdbd]">
                  <p className="text-white font-sans font-semibold text-xs">Recent verified sandbox events:</p>
                  {paymentEvents.slice(0, 3).map((ev) => (
                    <div key={ev.id} className="truncate">
                      {ev.event_type} · {ev.plan_tier.toUpperCase()} · {ev.status}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Account Registration / Sign-in / Recovery */}
            <section className="border border-[#414141] bg-[#151515] p-6 space-y-4">
              <div className="flex gap-2 border-b border-[#2a2a2a] pb-3">
                {(['signin', 'register', 'recover'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAuthTab(tab)}
                    className={`px-3 py-1.5 font-display text-sm font-bold uppercase ${
                      authTab === tab ? 'bg-[#c8ff00] text-black' : 'bg-[#050505] text-[#bdbdbd]'
                    }`}
                  >
                    {tab === 'signin' ? 'Sign In' : tab === 'register' ? 'Register' : 'Recover'}
                  </button>
                ))}
              </div>

              {authTab === 'signin' && (
                <form onSubmit={handleSignIn} className="space-y-3">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#c8ff00] py-2.5 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
                  >
                    Sign In
                  </button>
                </form>
              )}

              {authTab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-3">
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Display name"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min 8 characters)"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#c8ff00] py-2.5 font-display text-sm font-extrabold uppercase text-black hover:bg-[#b2e600]"
                  >
                    Create Account
                  </button>
                </form>
              )}

              {authTab === 'recover' && (
                <form onSubmit={handleRecoveryConfirm} className="space-y-3">
                  <div className="flex gap-2">
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Account email"
                      className="flex-1 bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={handleRecoveryRequest}
                      className="border border-[#c8ff00] px-3 py-2 font-display text-xs font-bold uppercase text-[#c8ff00]"
                    >
                      Send Code
                    </button>
                  </div>
                  {sandboxCodeHint && (
                    <div className="border border-[#c59af2] bg-[#050505] p-2 text-xs text-[#c59af2] font-mono-tabular">
                      Sandbox recovery code: {sandboxCodeHint}
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="Recovery code"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full bg-[#050505] border border-[#414141] px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-2 bg-[#c8ff00] py-2.5 font-display text-sm font-extrabold uppercase text-black"
                  >
                    <KeyRound className="h-4 w-4" />
                    <span>Reset Password</span>
                  </button>
                </form>
              )}

              <div className="pt-2 border-t border-[#2a2a2a] flex items-center gap-2 text-xs text-[#bdbdbd]">
                <ShieldCheck className="h-4 w-4 text-[#c8ff00]" />
                <span>Passwords hashed with per-user scrypt salts on server.</span>
              </div>
            </section>
          </div>
        </div>
      </main>

      <Footer brand={brand} />
    </div>
  );
}
