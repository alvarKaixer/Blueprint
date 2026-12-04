import React, { useEffect, useState } from 'react';
import { Volume2, ShieldCheck, Download, Check, Play, WifiOff, LogOut, AtSign } from 'lucide-react';
import type { User, VoiceSettings } from '../types';
import {
  BLUEPRINT_VOICE_SAMPLE,
  isSpeechRecognitionSupported,
  RECOGNITION_LANGUAGES,
  SPEECH_SPEEDS,
  speakText,
  stopSpeaking,
} from '../lib/voice';
import {
  getOfflineBrainPreference,
  getOfflineBrainState,
  initOfflineBrain,
  isWebGPUSupported,
  setPreferOffline,
  subscribeOfflineBrain,
  type OfflineBrainState,
} from '../lib/offlineBrain';
import { api } from '../lib/api';

interface SettingsViewProps {
  user: User;
  voiceSettings: VoiceSettings;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onUpdateVoiceSettings: (next: VoiceSettings) => void;
  onNicknameUpdated: (user: User) => void;
  onLogout: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  voiceSettings,
  canInstallPwa,
  onInstallPwa,
  onUpdateVoiceSettings,
  onNicknameUpdated,
  onLogout,
}) => {
  const [nickname, setNickname] = useState(user.nickname);
  const [savingName, setSavingName] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [offlineState, setOfflineState] = useState<OfflineBrainState>(() => getOfflineBrainState());
  const [offlinePref, setOfflinePref] = useState(() => getOfflineBrainPreference());

  const micSupported = isSpeechRecognitionSupported();
  const offlineCapable = isWebGPUSupported();

  useEffect(() => {
    const unsub = subscribeOfflineBrain(setOfflineState);
    return () => {
      unsub();
      stopSpeaking();
    };
  }, []);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim()) return;
    setSavingName(true);
    try {
      const res = await api.updateNickname(user.id, nickname.trim());
      onNicknameUpdated(res.user);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-6 pb-4">
      {/* Add to Home Screen */}
      {canInstallPwa && (
        <section className="rounded-2xl bg-[#F4F7FB] p-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Add to Home Screen</h2>
            <p className="text-xs text-slate-500 mt-0.5">Open Blueprint like a full-screen app</p>
          </div>
          <button
            type="button"
            onClick={onInstallPwa}
            className="btn-pill-ink rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Install
          </button>
        </section>
      )}

      {/* Your Account & Name */}
      <section className="space-y-3">
        {user.username && (
          <div className="rounded-2xl bg-[#F4F7FB] border border-slate-200/70 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#0D2558] text-white flex items-center justify-center shrink-0">
                <AtSign className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Account Handle
                </p>
                <p className="text-sm font-bold text-slate-900 truncate">@{user.username}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="btn-bouncy rounded-full bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-rose-600 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Log out
            </button>
          </div>
        )}

        <div className="px-1">
          <h2 className="text-[13px] font-semibold text-slate-900">Your Name</h2>
          <p className="text-xs text-slate-500">What should Fey call you?</p>
        </div>
        <form onSubmit={handleSaveName} className="flex gap-2">
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={32}
            className="flex-1 rounded-2xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={savingName}
            className="btn-pill-ink rounded-full px-5 py-2.5 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {savedToast ? <Check className="w-3.5 h-3.5" /> : null}
            {savedToast ? 'Saved' : 'Save'}
          </button>
        </form>
      </section>

      <div className="border-t border-slate-100" />

      {/* Fey's Voice */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3 px-1">
          <div>
            <h2 className="text-[13px] font-semibold text-slate-900">Fey&apos;s Voice</h2>
            <p className="text-xs text-slate-500">
              {micSupported ? 'Voice and text ready' : 'Text mode ready'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (previewing) {
                stopSpeaking();
                setPreviewing(false);
                return;
              }
              setPreviewing(true);
              void speakText(BLUEPRINT_VOICE_SAMPLE, voiceSettings, {
                onStart: () => setPreviewing(true),
                onEnd: () => setPreviewing(false),
              });
            }}
            className={`rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              previewing ? 'bg-rose-500 text-white' : 'bg-[#F1F4F9] hover:bg-slate-200/80 text-slate-800'
            }`}
          >
            {previewing ? <Volume2 className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {previewing ? 'Stop' : 'Preview'}
          </button>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 px-1">
          <div>
            <label htmlFor="rec-lang" className="block text-xs font-medium text-slate-500 mb-1.5">
              Mic language
            </label>
            <select
              id="rec-lang"
              value={voiceSettings.recognitionLang}
              onChange={(e) =>
                onUpdateVoiceSettings({ ...voiceSettings, recognitionLang: e.target.value })
              }
              className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#0D2558] focus:bg-white focus:outline-none"
            >
              {RECOGNITION_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-500 mb-1.5">Speaking speed</span>
            <div className="inline-flex rounded-full bg-[#F1F4F9] p-1 gap-1 w-full sm:w-fit">
              {SPEECH_SPEEDS.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onUpdateVoiceSettings({ ...voiceSettings, speechRate: rate })}
                  className={`flex-1 sm:flex-none px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    voiceSettings.speechRate === rate
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* Study Offline */}
      <section className="space-y-3 px-1">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-slate-900">Study Offline</h2>
            <p className="text-xs text-slate-500">
              Save compact Fey on your device (~320 MB once on Wi-Fi)
            </p>
          </div>

          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              offlineState.status === 'ready'
                ? 'bg-emerald-50 text-emerald-700'
                : offlineCapable
                ? 'bg-[#F1F4F9] text-slate-600'
                : 'bg-slate-100 text-slate-400'
            }`}
          >
            {offlineState.status === 'ready'
              ? 'Ready'
              : offlineCapable
              ? 'Available'
              : 'Unavailable'}
          </span>
        </div>

        {offlineState.status === 'loading' && (
          <div className="space-y-1.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 p-3.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>{offlineState.text || 'Downloading...'}</span>
              <span className="tabular-nums">{offlineState.progress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0D2558] transition-all duration-300"
                style={{ width: `${offlineState.progress}%` }}
              />
            </div>
          </div>
        )}

        {offlineState.error && (
          <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
            {offlineState.error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {offlineState.status === 'ready' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
              <Check className="w-3.5 h-3.5" />
              Offline Mode Ready
            </span>
          ) : (
            <button
              type="button"
              disabled={!offlineCapable || offlineState.status === 'loading'}
              onClick={() => {
                void initOfflineBrain().then(() => {
                  setOfflinePref(getOfflineBrainPreference());
                });
              }}
              className="btn-pill-ink rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {offlineState.status === 'loading'
                ? `Downloading ${offlineState.progress}%`
                : offlinePref.wasCached
                ? 'Load Offline Mode'
                : 'Download (~320 MB)'}
            </button>
          )}

          <button
            type="button"
            disabled={offlineState.status !== 'ready'}
            onClick={() => {
              const next = !offlinePref.preferOffline;
              setPreferOffline(next);
              setOfflinePref({ ...offlinePref, preferOffline: next });
            }}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              offlinePref.preferOffline && offlineState.status === 'ready'
                ? 'bg-[#0D2558] text-white'
                : 'bg-[#F1F4F9] text-slate-700 hover:bg-slate-200/80'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" />
            Always Offline: {offlinePref.preferOffline && offlineState.status === 'ready' ? 'On' : 'Off'}
          </button>
        </div>
      </section>

      <div className="border-t border-slate-100" />

      {/* Simple Privacy Note & Logout fallback for legacy accounts */}
      <section className="px-1 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-[#F1F4F9] text-slate-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="text-xs text-slate-500 leading-relaxed">
            <p className="font-semibold text-slate-800">Your Privacy</p>
            <p className="mt-0.5">
              Your notes stay yours—you can delete any deck or session anytime. Blueprint never saves your voice recordings, only text.
            </p>
          </div>
        </div>
        {!user.username && (
          <button
            type="button"
            onClick={onLogout}
            className="btn-bouncy rounded-full bg-[#F1F4F9] hover:bg-rose-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:text-rose-600 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            Switch Account
          </button>
        )}
      </section>
    </div>
  );
};
