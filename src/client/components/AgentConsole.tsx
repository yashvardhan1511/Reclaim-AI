import React, { useState } from 'react';
import {
  Activity,
  Bot,
  Cpu,
  Key,
  Play,
  Sparkles,
} from 'lucide-react';
import type { AgentTraceEvent, PlatformSettings } from '../../shared/types.js';
import { api } from '../api.js';

interface AgentConsoleProps {
  traces: AgentTraceEvent[];
  settings: PlatformSettings;
  viewerId: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const STEP_BADGE: Record<string, string> = {
  INGEST: 'bg-slate-100 text-slate-700',
  VISION_PARSE: 'bg-indigo-100 text-indigo-800',
  SEMANTIC_MATCH: 'bg-blue-100 text-blue-800',
  SPATIOTEMPORAL_RANK: 'bg-violet-100 text-violet-800',
  NOTIFY: 'bg-amber-100 text-amber-800',
  QUESTION_GEN: 'bg-orange-100 text-orange-800',
  OWNERSHIP_VERIFY: 'bg-emerald-100 text-emerald-800',
  RECOVERY_COORDINATE: 'bg-cyan-100 text-cyan-800',
  HANDOVER_COMPLETE: 'bg-emerald-600 text-white',
};

export const AgentConsole: React.FC<AgentConsoleProps> = ({
  traces,
  settings,
  viewerId,
  onRefresh,
  onToast,
}) => {
  const [scanning, setScanning] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await api.runScan(viewerId);
      await onRefresh();
      onToast(
        res.count > 0
          ? `Autonomous scan discovered ${res.count} new match(es)!`
          : 'Autonomous scan complete — all active items up to date.',
        res.count > 0 ? 'success' : 'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Scan failed', 'error');
    } finally {
      setScanning(false);
    }
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey(true);
    try {
      const res = await api.saveGeminiKey(apiKeyInput || null);
      setApiKeyInput('');
      await onRefresh();
      onToast(
        res.geminiConfigured
          ? `Connected Gemini Vision & Reasoning (${res.activeModel})`
          : 'Switched to Reclaim Local Multimodal Engine',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update API key', 'error');
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Config & Controls */}
      <div className="space-y-4 lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">Agent Runtime Engine</h3>
          </div>
          <div className="mt-3 space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Active Pipeline</span>
              <span className="font-semibold text-slate-900">{settings.activeModel}</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Auto-Match Threshold</span>
              <span className="font-semibold text-slate-900">{settings.autoMatchThreshold}%</span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
              <span>Verification Pass</span>
              <span className="font-semibold text-slate-900">
                {settings.verificationPassThreshold}%
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {scanning ? 'Scanning Active Pool...' : 'Run Autonomous Match Scan'}
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2">
            <Key className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">Optional Gemini API Upgrade</h3>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Works 100% offline with built-in CV + semantic NLP. Optionally attach a Gemini API key
            in memory for live Vision OCR &amp; LLM answer grading.
          </p>
          <form onSubmit={handleSaveKey} className="mt-3 space-y-2">
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={settings.geminiConfigured ? 'Gemini key active (enter to replace)' : 'AIza... (optional)'}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={savingKey}
                className="flex-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {settings.geminiConfigured ? 'Update Key' : 'Enable Gemini Vision'}
              </button>
              {settings.geminiConfigured && (
                <button
                  type="button"
                  onClick={() => api.saveGeminiKey(null).then(onRefresh)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {/* Right Trace Feed */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-blue-600" />
            <h3 className="text-base font-bold text-slate-900">
              Autonomous Agent Execution Trace ({traces.length})
            </h3>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
            <Sparkles className="h-3 w-3" /> Live Workflow Telemetry
          </span>
        </div>

        <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
          {traces.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-slate-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-slate-500" />
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      STEP_BADGE[t.step] ?? 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {t.step}
                  </span>
                  <span className="text-xs font-semibold text-slate-900">{t.summary}</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(t.createdAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="mt-1 pl-6 text-xs text-slate-600">{t.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
