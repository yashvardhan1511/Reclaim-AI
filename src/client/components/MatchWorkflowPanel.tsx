import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { ItemMatch, MapZone, UserPersona } from '../../shared/types.js';
import { api } from '../api.js';

interface MatchWorkflowPanelProps {
  matches: ItemMatch[];
  zones: MapZone[];
  currentUser: UserPersona;
  selectedMatchId: string | null;
  onSelectMatch: (id: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  candidate: { label: 'Candidate', cls: 'bg-slate-100 text-slate-700' },
  notified: { label: 'Verification Ready', cls: 'bg-amber-100 text-amber-800 border border-amber-200' },
  verifying: { label: 'Verifying', cls: 'bg-amber-100 text-amber-800' },
  needs_followup: { label: 'Follow-Up Required', cls: 'bg-orange-100 text-orange-800 border border-orange-200' },
  verified: { label: 'Verified', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Verification Failed', cls: 'bg-rose-100 text-rose-800 border border-rose-200' },
  recovery_in_progress: { label: 'Safe Handover Active', cls: 'bg-blue-100 text-blue-800 border border-blue-200' },
  recovered: { label: 'Recovered', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200' },
};

export const MatchWorkflowPanel: React.FC<MatchWorkflowPanelProps> = ({
  matches,
  zones,
  currentUser,
  selectedMatchId,
  onSelectMatch,
  onRefresh,
  onToast,
}) => {
  const activeMatch =
    matches.find((m) => m.id === selectedMatchId) ?? matches[0] ?? null;

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submittingVerify, setSubmittingVerify] = useState(false);
  const [chatText, setChatText] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (!activeMatch) return;
    const prefill: Record<string, string> = {};
    for (const q of activeMatch.questions) {
      prefill[q.id] = q.userAnswer ?? '';
    }
    setAnswers(prefill);
    setPinInput('');
  }, [activeMatch?.id, activeMatch?.questions.length]);

  if (matches.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <Bot className="mx-auto mb-3 h-10 w-10 text-slate-400" />
        <h3 className="text-base font-semibold text-slate-800">No Autonomous Matches Yet</h3>
        <p className="mt-1 text-sm text-slate-500">
          Submit a Lost or Found report, or click &ldquo;Run Autonomous Scan&rdquo; to detect matches.
        </p>
      </div>
    );
  }

  if (!activeMatch) return null;

  const lost = activeMatch.lostItem;
  const found = activeMatch.foundItem;
  const safeHubs = zones.filter((z) => z.isSafeHub);
  const isOwnerOrSteward =
    currentUser.role === 'steward' || lost?.reporterId === currentUser.id;
  const isParticipant =
    currentUser.role === 'steward' ||
    lost?.reporterId === currentUser.id ||
    found?.reporterId === currentUser.id;

  const canAnswerQuestions =
    activeMatch.status === 'notified' ||
    activeMatch.status === 'verifying' ||
    activeMatch.status === 'needs_followup';

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingVerify(true);
    try {
      const payload = activeMatch.questions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] ?? '',
      }));
      const res = await api.submitVerification(activeMatch.id, currentUser.id, payload);
      await onRefresh();
      if (res.match.status === 'recovery_in_progress') {
        onToast('Ownership verified! Safe Hub recovery plan unlocked.', 'success');
      } else if (res.match.status === 'needs_followup') {
        onToast('Agent requested 1 clarifying follow-up question.', 'info');
      } else {
        onToast('Verification unsuccessful — details did not match.', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Verification error', 'error');
    } finally {
      setSubmittingVerify(false);
    }
  };

  const handleSelectSlot = async (slot: string, hubId?: string) => {
    setBusyAction(true);
    try {
      await api.selectSlot(activeMatch.id, currentUser.id, slot, hubId);
      await onRefresh();
      onToast(`Pickup window updated: ${slot}`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not set slot', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    setBusyAction(true);
    try {
      await api.sendRecoveryMessage(
        activeMatch.id,
        currentUser.id,
        currentUser.id,
        chatText.trim()
      );
      setChatText('');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Message failed', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await api.confirmHandover(activeMatch.id, currentUser.id, pinInput);
      await onRefresh();
      onToast('Handover PIN confirmed! Item marked RECOVERED.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Invalid PIN', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const badge = STATUS_BADGES[activeMatch.status] ?? STATUS_BADGES.candidate;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Queue */}
      <div className="space-y-3 lg:col-span-4">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Autonomous Match Queue ({matches.length})
          </h2>
        </div>

        <div className="space-y-2.5">
          {matches.map((m) => {
            const st = STATUS_BADGES[m.status] ?? STATUS_BADGES.candidate;
            const isSelected = m.id === activeMatch.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`w-full rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/15'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>
                    {st.label}
                  </span>
                  <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                    {m.scores.overall}% Match
                  </span>
                </div>
                <p className="mt-2 line-clamp-1 text-sm font-semibold text-slate-900">
                  {m.lostItem?.title ?? 'Lost Item'}
                </p>
                <p className="line-clamp-1 text-xs text-slate-500">
                  ↔ {m.foundItem?.title ?? 'Found Item'}
                </p>
                <div className="mt-2.5 flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {m.scores.distanceMeters}m apart
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {m.scores.timeDeltaHours}h delta
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Detail Inspector */}
      <div className="space-y-5 lg:col-span-8">
        {/* Header Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                  {badge.label}
                </span>
                <span className="text-xs text-slate-400">ID: {activeMatch.id}</span>
              </div>
              <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                {lost?.title} ↔ {found?.title}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">{activeMatch.agentDecisionReason}</p>
            </div>
            <div className="text-right">
              <div className="text-2xl font-extrabold text-blue-600">{activeMatch.scores.overall}%</div>
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Composite Match
              </div>
            </div>
          </div>

          {/* Side by side Lost vs Found */}
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {lost && (
              <div className="rounded-xl border border-rose-100 bg-rose-50/30 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-bold uppercase text-rose-700">
                    Lost Report
                  </span>
                  <span className="text-xs text-slate-500">Owner: {lost.reporterName}</span>
                </div>
                <div className="flex gap-3">
                  {lost.imageDataUrl && (
                    <img
                      src={lost.imageDataUrl}
                      alt={lost.title}
                      className="h-20 w-24 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900">{lost.title}</h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{lost.description}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      <MapPin className="mr-1 inline h-3 w-3" />
                      {lost.location.zoneName} • {new Date(lost.occurredAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {found && (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold uppercase text-emerald-700">
                    Found Report
                  </span>
                  <span className="text-xs text-slate-500">Finder: {found.reporterName}</span>
                </div>
                <div className="flex gap-3">
                  {found.imageDataUrl && (
                    <img
                      src={found.imageDataUrl}
                      alt={found.title}
                      className="h-20 w-24 shrink-0 rounded-lg border border-slate-200 bg-white object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900">{found.title}</h4>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-600">{found.description}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      <MapPin className="mr-1 inline h-3 w-3" />
                      {found.location.zoneName} • {new Date(found.occurredAt).toLocaleString()}
                    </p>
                  </div>
                </div>
                {!found.hiddenTraits && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] text-slate-600">
                    <Lock className="h-3.5 w-3.5 text-amber-600" />
                    Confidential item traits protected until ownership verification passes.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4-Factor Score Bars */}
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Image Visual', value: activeMatch.scores.imageScore, color: 'bg-indigo-600' },
              { label: 'Description AI', value: activeMatch.scores.descriptionScore, color: 'bg-blue-600' },
              { label: 'Location Prox.', value: activeMatch.scores.locationScore, color: 'bg-emerald-600' },
              { label: 'Time Plausibility', value: activeMatch.scores.timestampScore, color: 'bg-violet-600' },
            ].map((metric) => (
              <div key={metric.label} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">{metric.label}</span>
                  <span className="font-bold text-slate-900">{metric.value}%</span>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${metric.color}`}
                    style={{ width: `${metric.value}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Reasoning Bullets */}
          <div className="mt-4 rounded-xl bg-slate-50 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" /> AI Multimodal Reasoning
            </div>
            <ul className="space-y-1 text-xs text-slate-600">
              {activeMatch.scores.reasoning.map((r, i) => (
                <li key={i}>• {r}</li>
              ))}
              {activeMatch.scores.matchedAttributes.map((a, i) => (
                <li key={`a-${i}`} className="text-emerald-700">
                  ✓ {a}
                </li>
              ))}
              {activeMatch.scores.discrepancies.map((d, i) => (
                <li key={`d-${i}`} className="text-amber-700">
                  ! {d}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Step 2: Autonomous Ownership Verification */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-amber-600" />
              <h3 className="text-base font-bold text-slate-900">
                Agentic Ownership Verification Challenge
              </h3>
            </div>
            {activeMatch.verificationConfidence > 0 && (
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  activeMatch.verificationConfidence >= 72
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                Confidence: {activeMatch.verificationConfidence}%
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Questions are dynamically synthesized from confidential details recorded by the finder.
          </p>

          <form onSubmit={handleVerifySubmit} className="mt-4 space-y-4">
            {activeMatch.questions.map((q, idx) => (
              <div key={q.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <label className="text-sm font-medium text-slate-800">
                    Q{idx + 1}. {q.question}
                  </label>
                  <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                    {q.difficulty}
                  </span>
                </div>

                <input
                  type="text"
                  disabled={!canAnswerQuestions || !isOwnerOrSteward}
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder={
                    isOwnerOrSteward
                      ? 'Type your identifying answer...'
                      : `Switch persona to ${lost?.reporterName ?? 'Owner'} to answer`
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-100"
                />

                {q.evaluation && (
                  <div
                    className={`mt-2 flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs ${
                      q.evaluation.verdict === 'pass'
                        ? 'bg-emerald-50 text-emerald-800'
                        : q.evaluation.verdict === 'partial'
                        ? 'bg-amber-50 text-amber-800'
                        : 'bg-rose-50 text-rose-800'
                    }`}
                  >
                    {q.evaluation.verdict === 'pass' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : q.evaluation.verdict === 'partial' ? (
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      <strong>{q.evaluation.score}%</strong> — {q.evaluation.rationale}
                    </span>
                  </div>
                )}
              </div>
            ))}

            {canAnswerQuestions && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {!isOwnerOrSteward ? (
                  <p className="text-xs font-medium text-amber-700">
                    Viewing as {currentUser.name}. Switch to <strong>{lost?.reporterName}</strong> in the top bar to answer as the owner.
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Tip: Include specific colors, markings, accessories, or exact spot details.
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submittingVerify || !isOwnerOrSteward}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-50"
                >
                  <Bot className="h-4 w-4" />
                  {submittingVerify ? 'Agent Evaluating...' : 'Submit to Verification Agent'}
                </button>
              </div>
            )}
          </form>
        </div>

        {/* Step 3: Safe Hub Recovery & Handover Workflow */}
        {activeMatch.recoveryPlan && (
          <div className="rounded-2xl border border-blue-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 text-blue-700">
                  <KeyRound className="h-5 w-5" />
                  <h3 className="text-base font-bold text-slate-900">
                    Autonomous Safe Recovery & Handover
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Exchange Hub: <strong>{activeMatch.recoveryPlan.hubName}</strong> —{' '}
                  {activeMatch.recoveryPlan.hubAddress}
                </p>
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                  Handover PIN
                </div>
                <div className="font-mono text-lg font-extrabold tracking-widest text-blue-900">
                  {activeMatch.recoveryPlan.handoverPin}
                </div>
              </div>
            </div>

            {/* Slot & Hub Picker */}
            {activeMatch.status !== 'recovered' && (
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    1. Select Safe Exchange Hub
                  </label>
                  <select
                    disabled={busyAction || !isParticipant}
                    value={activeMatch.recoveryPlan.hubId}
                    onChange={(e) =>
                      handleSelectSlot(
                        activeMatch.recoveryPlan?.selectedSlot ??
                          activeMatch.recoveryPlan?.proposedSlots[0] ??
                          '',
                        e.target.value
                      )
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                  >
                    {safeHubs.map((hub) => (
                      <option key={hub.id} value={hub.id}>
                        {hub.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    2. Choose Coordinated Meetup Window
                  </label>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {activeMatch.recoveryPlan.proposedSlots.map((slot) => {
                      const active = activeMatch.recoveryPlan?.selectedSlot === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={busyAction || !isParticipant}
                          onClick={() => handleSelectSlot(slot)}
                          className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                            active
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Recovery Chat Thread */}
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                <MessageSquare className="h-3.5 w-3.5" /> Agent-Moderated Handover Thread
              </div>
              <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                {activeMatch.recoveryPlan.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl px-3 py-2 text-xs ${
                      msg.senderRole === 'agent'
                        ? 'border border-blue-200 bg-blue-50 text-blue-950'
                        : 'border border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <div className="mb-0.5 flex items-center justify-between text-[11px]">
                      <span className="font-bold">
                        {msg.senderRole === 'agent' ? '🤖 ' : ''}
                        {msg.senderName}
                      </span>
                      <span className="text-slate-400">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p>{msg.text}</p>
                  </div>
                ))}
              </div>

              {activeMatch.status !== 'recovered' && (
                <form onSubmit={handleSendMessage} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    disabled={busyAction || !isParticipant}
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Coordinate arrival or ask the recovery agent (e.g., 'Arrived at the desk')..."
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || !isParticipant || !chatText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </form>
              )}
            </div>

            {/* PIN Handover Completion */}
            {activeMatch.status === 'recovered' ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-5 w-5" />
                Case Closed — Physical handover verified and both items marked RECOVERED!
              </div>
            ) : (
              <form
                onSubmit={handleConfirmPin}
                className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div>
                  <div className="text-xs font-bold text-slate-800">Complete Physical Handover</div>
                  <div className="text-[11px] text-slate-500">
                    Enter the 6-digit Handover PIN once the item changes hands.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder="6-digit PIN"
                    className="w-32 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-center font-mono text-sm tracking-widest focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction || pinInput.trim().length < 6}
                    className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Confirm Return
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
