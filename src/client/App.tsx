import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Bot,
  CheckCircle2,
  Compass,
  MapPin,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { BootstrapPayload } from './api.js';
import { api } from './api.js';
import { AgentConsole } from './components/AgentConsole.js';
import { InteractiveMap } from './components/InteractiveMap.js';
import { MatchWorkflowPanel } from './components/MatchWorkflowPanel.js';
import { ReportItemForm } from './components/ReportItemForm.js';

type TabKey = 'matches' | 'report' | 'catalog' | 'agent';

export default function App() {
  const [viewerId, setViewerId] = useState('user_alex');
  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('matches');
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'success' | 'error' } | null>(
    null
  );

  const showToast = useCallback(
    (msg: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ msg, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.msg === msg ? null : prev));
      }, 4500);
    },
    []
  );

  const loadBootstrap = useCallback(async (uid = viewerId) => {
    try {
      const res = await api.bootstrap(uid);
      setData(res);
      setSelectedMatchId((prev) => prev ?? res.matches[0]?.id ?? null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load data', 'error');
    } finally {
      setLoading(false);
    }
  }, [viewerId, showToast]);

  useEffect(() => {
    loadBootstrap(viewerId);
  }, [viewerId, loadBootstrap]);

  const currentUser = useMemo(() => {
    if (!data) return null;
    return data.users.find((u) => u.id === viewerId) ?? data.users[0] ?? null;
  }, [data, viewerId]);

  const unreadCount = useMemo(
    () => (data ? data.notifications.filter((n) => !n.read).length : 0),
    [data]
  );

  const filteredCatalog = useMemo(() => {
    if (!data) return [];
    const q = catalogSearch.trim().toLowerCase();
    return data.items.filter((item) => {
      if (catalogFilter !== 'all' && item.type !== catalogFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.zoneName.toLowerCase().includes(q) ||
        (item.brand ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, catalogFilter, catalogSearch]);

  if (loading || !data || !currentUser) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 shadow-xs">
          <Bot className="h-5 w-5 animate-pulse text-blue-600" />
          <span className="text-sm font-semibold text-slate-700">
            Initializing Reclaim AI Platform...
          </span>
        </div>
      </div>
    );
  }

  const openItemsCount = data.items.filter((i) => i.status !== 'recovered').length;
  const activeMatchesCount = data.matches.filter(
    (m) => m.status !== 'recovered' && m.status !== 'rejected'
  ).length;
  const recoveredCount = data.matches.filter((m) => m.status === 'recovered').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-xs font-semibold shadow-lg ${
              toast.tone === 'success'
                ? 'bg-emerald-600 text-white'
                : toast.tone === 'error'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 text-white'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{toast.msg}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="ml-2 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                  Reclaim AI
                </h1>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-blue-700">
                  Agentic Lost &amp; Found
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Multimodal Vision • Spatio-Temporal Matching • Autonomous Verification
              </p>
            </div>
          </div>

          {/* Nav Tabs */}
          <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
            {[
              { id: 'matches', label: `Matches (${data.matches.length})`, icon: ShieldCheck },
              { id: 'report', label: 'Report Lost / Found', icon: PlusCircle },
              { id: 'catalog', label: `Catalog & Map (${data.items.length})`, icon: Compass },
              { id: 'agent', label: 'Agent Console', icon: Bot },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as TabKey)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Persona Switcher & Notifications */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <UserCheck className="h-3.5 w-3.5 text-slate-500" />
              <select
                aria-label="Active User Persona"
                value={viewerId}
                onChange={(e) => setViewerId(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 focus:outline-none"
              >
                {data.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} (Trust {u.trustScore})
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
                title="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:w-96">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold text-slate-800">
                      Agent Notifications ({data.notifications.length})
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.markAllRead(viewerId);
                          await loadBootstrap();
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {data.notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-400">
                        No alerts for {currentUser.name} yet.
                      </p>
                    ) : (
                      data.notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await api.markNotificationRead(n.id);
                            if (n.matchId) {
                              setSelectedMatchId(n.matchId);
                              setActiveTab('matches');
                            }
                            setShowNotifications(false);
                            await loadBootstrap();
                          }}
                          className={`w-full rounded-xl border p-2.5 text-left transition ${
                            n.read
                              ? 'border-slate-100 bg-white'
                              : 'border-blue-200 bg-blue-50/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">{n.title}</span>
                            {!n.read && <span className="h-2 w-2 rounded-full bg-blue-600" />}
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Compact Metrics Bar */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active Reports
            </div>
            <div className="mt-1 text-2xl font-extrabold text-slate-900">{openItemsCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Autonomous Matches
            </div>
            <div className="mt-1 text-2xl font-extrabold text-blue-600">{activeMatchesCount}</div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Items Recovered
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-2xl font-extrabold text-emerald-600">
              {recoveredCount}
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              AI Engine Status
            </div>
            <div className="mt-1 truncate text-sm font-bold text-slate-800">
              {data.settings.activeModel}
            </div>
          </div>
        </div>

        {activeTab === 'matches' && (
          <MatchWorkflowPanel
            matches={data.matches}
            zones={data.zones}
            currentUser={currentUser}
            selectedMatchId={selectedMatchId}
            onSelectMatch={(id) => setSelectedMatchId(id)}
            onRefresh={() => loadBootstrap()}
            onToast={showToast}
          />
        )}

        {activeTab === 'report' && (
          <ReportItemForm
            zones={data.zones}
            currentUser={currentUser}
            onSubmitted={async (matchId) => {
              await loadBootstrap();
              if (matchId) {
                setSelectedMatchId(matchId);
                setActiveTab('matches');
              } else {
                setActiveTab('catalog');
              }
            }}
            onToast={showToast}
          />
        )}

        {activeTab === 'catalog' && (
          <div className="space-y-6">
            <InteractiveMap
              zones={data.zones}
              items={filteredCatalog}
              matches={data.matches}
              highlightedMatchId={selectedMatchId}
              heightClass="h-80"
              onSelectItem={(item) => {
                const linkedMatch = data.matches.find(
                  (m) => m.lostItemId === item.id || m.foundItemId === item.id
                );
                if (linkedMatch) {
                  setSelectedMatchId(linkedMatch.id);
                  setActiveTab('matches');
                } else {
                  showToast(`${item.type.toUpperCase()}: ${item.title} (${item.location.zoneName})`, 'info');
                }
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 rounded-xl bg-white p-1 border border-slate-200">
                {(['all', 'lost', 'found'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCatalogFilter(f)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                      catalogFilter === f
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search items, brands, locations..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCatalog.map((item) => {
                const linkedMatch = data.matches.find(
                  (m) => m.lostItemId === item.id || m.foundItemId === item.id
                );
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div>
                      <div className="mb-3 flex items-center justify-between">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            item.type === 'lost'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold uppercase text-slate-600">
                          {item.status.replace('_', ' ')}
                        </span>
                      </div>

                      {item.imageDataUrl && (
                        <img
                          src={item.imageDataUrl}
                          alt={item.title}
                          className="mb-3 h-36 w-full rounded-xl border border-slate-100 bg-slate-50 object-cover"
                        />
                      )}

                      <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">{item.description}</p>

                      <div className="mt-3 space-y-1 text-[11px] text-slate-500">
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          <span>
                            {item.location.zoneName}
                            {item.location.venueDetail ? ` • ${item.location.venueDetail}` : ''}
                          </span>
                        </div>
                        <div>Reported by {item.reporterName}</div>
                      </div>

                      {item.imageFeatures && (
                        <div className="mt-3 flex flex-wrap gap-1">
                          {item.imageFeatures.dominantColors.slice(0, 3).map((c) => (
                            <span
                              key={c}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                            >
                              {c}
                            </span>
                          ))}
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                            {item.category}
                          </span>
                        </div>
                      )}
                    </div>

                    {linkedMatch && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMatchId(linkedMatch.id);
                          setActiveTab('matches');
                        }}
                        className="mt-4 w-full rounded-xl border border-blue-200 bg-blue-50 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                      >
                        Inspect {linkedMatch.scores.overall}% Match →
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'agent' && (
          <AgentConsole
            traces={data.traces}
            settings={data.settings}
            viewerId={viewerId}
            onRefresh={() => loadBootstrap()}
            onToast={showToast}
          />
        )}
      </main>
    </div>
  );
}
