import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Mic,
  Square,
  Send,
  Volume2,
  VolumeX,
  BookOpen,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { MascotCompanion, type MascotMood } from './MascotCompanion';
import type { GapReport, QuizData, Session, Topic, VoiceSettings } from '../types';
import { api, ApiError } from '../lib/api';
import {
  getOfflineBrainPreference,
  isOfflineBrainReady,
  offlineFeynmanReply,
  offlineGenerateGapReport,
  offlineGenerateQuiz,
} from '../lib/offlineBrain';
import {
  getSpeechRecognitionCtor,
  isSpeechRecognitionSupported,
  playBase64Audio,
  speakText,
  SPEECH_SPEEDS,
  stopSpeaking,
  warmNaturalVoice,
} from '../lib/voice';

interface FeynmanStageProps {
  topic: Topic;
  session: Session;
  initialAudioBase64?: string | null;
  initialAudioMimeType?: string | null;
  voiceSettings: VoiceSettings;
  onUpdateVoiceSettings: (next: VoiceSettings) => void;
  onSessionUpdated: (session: Session) => void;
  onCompleted: (payload: { session: Session; topic: Topic; report: GapReport; quiz: QuizData }) => void;
  onExit: () => void;
}

export const FeynmanStage: React.FC<FeynmanStageProps> = ({
  topic,
  session,
  initialAudioBase64,
  initialAudioMimeType,
  voiceSettings,
  onUpdateVoiceSettings,
  onSessionUpdated,
  onCompleted,
  onExit,
}) => {
  const [draft, setDraft] = useState('');
  const [interimText, setInterimText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const micSupported = isSpeechRecognitionSupported();

  const recognitionRef = useRef<InstanceType<NonNullable<ReturnType<typeof getSpeechRecognitionCtor>>> | null>(null);
  const recordingIntentRef = useRef(false);
  const committedBeforeStartRef = useRef('');
  const accumulatedFinalRef = useRef('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hasSpokenInitialRef = useRef(false);

  const transcript = session.transcript || [];
  const userTurnCount = transcript.filter((m) => m.role === 'user').length;
  const lastAssistantMsg = [...transcript].reverse().find((m) => m.role === 'assistant');

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcript.length, isSending]);

  useEffect(() => {
    warmNaturalVoice();
    const interval = window.setInterval(() => {
      warmNaturalVoice();
    }, 14_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!hasSpokenInitialRef.current && lastAssistantMsg && voiceSettings.autoReadAloud) {
      hasSpokenInitialRef.current = true;
      if (initialAudioBase64) {
        void playBase64Audio(
          initialAudioBase64,
          lastAssistantMsg.content,
          voiceSettings,
          {
            onStart: () => setIsSpeaking(true),
            onEnd: () => setIsSpeaking(false),
          },
          initialAudioMimeType || 'audio/wav'
        );
      } else {
        void speakText(lastAssistantMsg.content, voiceSettings, {
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false),
        });
      }
    }
    return () => {
      stopSpeaking();
      recordingIntentRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSpeak = (text: string) => {
    void speakText(text, voiceSettings, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  };

  const handleStopSpeaking = () => {
    stopSpeaking();
    setIsSpeaking(false);
  };

  const startRecognitionInstance = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = voiceSettings.recognitionLang || 'en-US';

    rec.onresult = (event) => {
      let newlyFinal = '';
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          newlyFinal += chunk;
        } else {
          interim += chunk;
        }
      }
      if (newlyFinal) {
        accumulatedFinalRef.current = `${accumulatedFinalRef.current} ${newlyFinal}`.replace(/\s+/g, ' ').trim();
      }
      setInterimText(interim.trim());
      const combined = [committedBeforeStartRef.current, accumulatedFinalRef.current, interim.trim()]
        .filter(Boolean)
        .join(' ')
        .trim();
      setDraft(combined);
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        recordingIntentRef.current = false;
        setIsRecording(false);
        setError('Microphone permission was blocked. Allow mic access in Chrome or type below.');
      } else if (event.error === 'network') {
        recordingIntentRef.current = false;
        setIsRecording(false);
        setError('Voice input needs an internet connection in Chrome—you can still type below!');
      }
    };

    rec.onend = () => {
      if (recordingIntentRef.current) {
        try {
          startRecognitionInstance();
        } catch {
          recordingIntentRef.current = false;
          setIsRecording(false);
        }
      } else {
        setIsRecording(false);
        setInterimText('');
      }
    };

    recognitionRef.current = rec;
    rec.start();
  };

  const handleToggleMic = () => {
    setError(null);
    if (isSpeaking) {
      handleStopSpeaking();
    }

    if (isRecording) {
      recordingIntentRef.current = false;
      setIsRecording(false);
      setInterimText('');
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      warmNaturalVoice();
      return;
    }

    warmNaturalVoice();

    committedBeforeStartRef.current = draft.trim();
    accumulatedFinalRef.current = '';
    recordingIntentRef.current = true;
    setIsRecording(true);
    try {
      startRecognitionInstance();
    } catch {
      recordingIntentRef.current = false;
      setIsRecording(false);
      setError('Could not start microphone. You can type your explanation directly.');
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const message = draft.trim();
    if (!message || isSending) return;

    if (isRecording) {
      recordingIntentRef.current = false;
      setIsRecording(false);
      setInterimText('');
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    }
    handleStopSpeaking();

    setError(null);
    setIsSending(true);
    setDraft('');

    const nextTranscript = [
      ...transcript,
      { role: 'user' as const, content: message, timestamp: new Date().toISOString() },
    ];
    const optimisticSession: Session = {
      ...session,
      transcript: nextTranscript,
    };
    onSessionUpdated(optimisticSession);

    const { preferOffline } = getOfflineBrainPreference();
    const forceLocal =
      (preferOffline && isOfflineBrainReady()) ||
      !navigator.onLine ||
      session.id.startsWith('offline-');

    const runLocalReply = async () => {
      const localText = await offlineFeynmanReply(topic, nextTranscript);
      const localSession: Session = {
        ...optimisticSession,
        transcript: [
          ...nextTranscript,
          { role: 'assistant', content: localText, timestamp: new Date().toISOString() },
        ],
      };
      onSessionUpdated(localSession);
      if (voiceSettings.autoReadAloud) {
        handleSpeak(localText);
      }
    };

    try {
      if (forceLocal) {
        if (!isOfflineBrainReady() && !navigator.onLine) {
          throw new ApiError(
            "You're offline! Turn on Offline Mode in Settings while on Wi-Fi to chat without internet.",
            0,
            { offline: true }
          );
        }
        await runLocalReply();
        return;
      }

      const res = await api.sendFeynmanTurn(session.id, message, {
        speed: voiceSettings.speechRate,
        includeAudio: voiceSettings.autoReadAloud,
      });

      if (res.offline && isOfflineBrainReady()) {
        await runLocalReply();
        return;
      }

      if (voiceSettings.autoReadAloud && res.reply?.content) {
        if (res.audioBase64) {
          void playBase64Audio(
            res.audioBase64,
            res.reply.content,
            voiceSettings,
            {
              onStart: () => setIsSpeaking(true),
              onEnd: () => setIsSpeaking(false),
            },
            res.audioMimeType || 'audio/wav'
          );
        } else {
          handleSpeak(res.reply.content);
        }
      }

      onSessionUpdated(res.session);
    } catch (err) {
      if (isOfflineBrainReady() && !(err instanceof ApiError && err.status === 400)) {
        try {
          await runLocalReply();
          return;
        } catch {
          // fall through
        }
      }
      setDraft(message);
      onSessionUpdated(session);
      setError(err instanceof ApiError ? err.message : 'Fey had a quick hiccup replying. Try sending that again!');
    } finally {
      setIsSending(false);
    }
  };

  const handleEndSession = async () => {
    if (userTurnCount === 0) {
      setError('Explain at least one part of this topic to Fey before finishing!');
      return;
    }
    handleStopSpeaking();
    if (isRecording) {
      recordingIntentRef.current = false;
      setIsRecording(false);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    }

    setError(null);
    setIsEnding(true);

    const { preferOffline } = getOfflineBrainPreference();
    const forceLocal =
      (preferOffline && isOfflineBrainReady()) ||
      !navigator.onLine ||
      session.id.startsWith('offline-');

    const runLocalEnd = async () => {
      const report = await offlineGenerateGapReport(topic, transcript);
      const quiz = await offlineGenerateQuiz(topic, report);
      const updatedTopic: Topic = { ...topic, status: report.suggested_status || 'shaky' };
      const updatedSession: Session = { ...session, report, quiz };
      onCompleted({ session: updatedSession, topic: updatedTopic, report, quiz });
    };

    try {
      if (forceLocal) {
        if (!isOfflineBrainReady() && !navigator.onLine) {
          throw new ApiError(
            "You're offline! Turn on Offline Mode in Settings to build your gap report offline.",
            0,
            { offline: true }
          );
        }
        await runLocalEnd();
        return;
      }

      const res = await api.endSession(session.id);
      onCompleted(res);
    } catch (err) {
      if (isOfflineBrainReady()) {
        try {
          await runLocalEnd();
          return;
        } catch {
          // fall through
        }
      }
      setError(err instanceof ApiError ? err.message : 'Could not build your gap report yet. Try again!');
      setIsEnding(false);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEECH_SPEEDS.indexOf(voiceSettings.speechRate);
    const nextRate = SPEECH_SPEEDS[(idx + 1) % SPEECH_SPEEDS.length];
    onUpdateVoiceSettings({ ...voiceSettings, speechRate: nextRate });
  };

  const mascotMood: MascotMood = isEnding
    ? 'thinking'
    : isRecording
    ? 'listening'
    : isSending
    ? 'thinking'
    : isSpeaking
    ? 'speaking'
    : 'idle';

  const statusText = isEnding
    ? 'Checking your notes...'
    : isRecording
    ? 'Listening...'
    : isSending
    ? 'Thinking...'
    : isSpeaking
    ? 'Speaking...'
    : 'Ready';

  return (
    <div className="min-h-screen bg-blueprint-dark flex flex-col">
      {/* Top Minimal Navigation Bar */}
      <header className="max-w-6xl w-full mx-auto px-5 sm:px-6 lg:px-8 pt-5 pb-4 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            handleStopSpeaking();
            onExit();
          }}
          aria-label="Back"
          className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/18 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="text-[11px] font-medium text-blue-200/75">Practice with Fey</p>
          <h1 className="text-[15px] lg:text-base font-semibold text-white truncate">{topic.title}</h1>
        </div>

        <button
          type="button"
          disabled={isEnding || isSending || userTurnCount === 0}
          onClick={handleEndSession}
          className="btn-pill-paper rounded-full px-4 py-1.5 text-xs font-semibold disabled:opacity-45 shrink-0 cursor-pointer"
        >
          {isEnding ? 'Grading...' : 'Finish'}
        </button>
      </header>

      {/* Main Split: Vertical on Mobile, Two-Column on Desktop */}
      <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-8 lg:px-8 lg:pb-8 min-h-0">
        {/* LEFT COLUMN: Fey Companion Stage */}
        <section className="lg:col-span-5 px-5 lg:px-0 pb-5 lg:pb-0 shrink-0 flex flex-col gap-4">
          <div className="lg:glass-strip lg:rounded-[30px] lg:p-7 flex lg:flex-col items-center lg:items-start gap-4 lg:gap-5">
            <div className="shrink-0">
              <MascotCompanion mood={mascotMood} size="md" badge={statusText} />
            </div>

            <div className="min-w-0 flex-1 w-full">
              {lastAssistantMsg && (
                <p className="text-[14px] lg:text-[15px] font-medium text-white/95 leading-relaxed line-clamp-3 lg:line-clamp-none">
                  &ldquo;{lastAssistantMsg.content}&rdquo;
                </p>
              )}

              {/* Compact Sleek Control Pills */}
              <div className="mt-3 lg:mt-4 flex flex-wrap items-center gap-1.5">
                {isSpeaking ? (
                  <button
                    type="button"
                    onClick={handleStopSpeaking}
                    className="rounded-full bg-rose-500 hover:bg-rose-600 text-white px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <VolumeX className="w-3 h-3" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => lastAssistantMsg && handleSpeak(lastAssistantMsg.content)}
                    className="btn-pill-paper rounded-full px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    Listen
                  </button>
                )}

                <button
                  type="button"
                  onClick={cycleSpeed}
                  className="btn-pill-glass rounded-full px-2.5 py-1.5 text-[11px] font-semibold tabular-nums cursor-pointer"
                >
                  {voiceSettings.speechRate.toFixed(2).replace(/\.00$/, '.0')}x
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateVoiceSettings({
                      ...voiceSettings,
                      recognitionLang: voiceSettings.recognitionLang === 'fil-PH' ? 'en-US' : 'fil-PH',
                    })
                  }
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    voiceSettings.recognitionLang === 'fil-PH'
                      ? 'bg-[#FDE047] text-[#091A3E]'
                      : 'btn-pill-glass'
                  }`}
                >
                  {voiceSettings.recognitionLang === 'fil-PH' ? 'TAG' : 'EN'}
                </button>

                <button
                  type="button"
                  onClick={() => setShowNotes((v) => !v)}
                  className={`rounded-full px-2.5 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    showNotes ? 'bg-white text-[#091A3E]' : 'btn-pill-glass'
                  }`}
                >
                  <BookOpen className="w-3 h-3" />
                  Notes
                </button>
              </div>
            </div>
          </div>

          {/* Collapsible Notes Reference */}
          {showNotes && (
            <div className="glass-strip rounded-2xl p-4 text-xs text-blue-50 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-blue-200">Quick reference</span>
                <button
                  type="button"
                  onClick={() => setShowNotes(false)}
                  className="text-blue-200 hover:text-white font-medium cursor-pointer"
                >
                  Hide
                </button>
              </div>
              <p className="leading-relaxed text-white/90">{topic.summary}</p>
              {topic.key_terms?.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {topic.key_terms.map((term, i) => (
                    <span key={i} className="rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium">
                      {term}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Crisp White Paper Chat Sheet */}
        <div className="lg:col-span-7 sheet-surface sheet-surface-desktop flex-1 flex flex-col min-h-0 lg:h-[calc(100vh-116px)] px-5 sm:px-6 pt-5 pb-5">
          {/* Transcript Feed */}
          <div className="flex-1 overflow-y-auto space-y-3 pr-1 pb-3">
            {transcript.map((msg, idx) => {
              const isUser = msg.role === 'user';
              return (
                <div key={idx} className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                  {!isUser && (
                    <img
                      src="/mascot.png"
                      alt="Fey"
                      className="w-7 h-7 object-contain shrink-0 mb-1"
                    />
                  )}
                  <div
                    className={`max-w-[82%] rounded-[20px] px-4 py-2.5 text-[14px] leading-relaxed ${
                      isUser
                        ? 'bg-[#0D2558] text-white rounded-br-sm'
                        : 'bg-[#F2F4F8] text-slate-800 rounded-bl-sm'
                    }`}
                  >
                    <p>{msg.content}</p>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleSpeak(msg.content)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0D2558]/70 hover:text-[#0D2558] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" /> Replay
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-end gap-2 justify-start">
                <img src="/mascot.png" alt="Fey" className="w-7 h-7 object-contain shrink-0 mb-1" />
                <div className="bg-[#F2F4F8] rounded-[20px] rounded-bl-sm px-4 py-3 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {error && (
            <div className="mb-2.5 rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-rose-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Minimalist Composer */}
          <form onSubmit={handleSend} className="pt-2 border-t border-slate-100 space-y-2.5 shrink-0">
            {!micSupported && (
              <p className="text-[11px] text-amber-700 bg-amber-50 rounded-xl px-3 py-1.5 font-medium">
                Voice input isn&apos;t supported in this browser—type below!
              </p>
            )}

            {isRecording && (
              <div className="flex items-center justify-between text-xs font-semibold text-rose-600 px-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  Listening — tap Finish when done
                </span>
                {interimText && <span className="text-slate-400 font-normal truncate max-w-[45%]">...{interimText}</span>}
              </div>
            )}

            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={
                micSupported
                  ? 'Tap Talk and explain out loud, or edit/type here...'
                  : 'Explain the topic in your own words...'
              }
              className="w-full rounded-2xl bg-[#F6F8FB] border border-slate-200/80 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0D2558] focus:bg-white focus:outline-none resize-none leading-relaxed"
            />

            <div className="flex items-center justify-between gap-2">
              {micSupported ? (
                <button
                  type="button"
                  disabled={isSending || isEnding}
                  onClick={handleToggleMic}
                  className={`rounded-full py-2.5 px-4 text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isRecording
                      ? 'bg-rose-500 hover:bg-rose-600 text-white'
                      : 'bg-[#F1F4F9] hover:bg-slate-200/80 text-slate-900'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      Finish
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-[#0D2558]" />
                      Tap to Talk
                    </>
                  )}
                </button>
              ) : (
                <span className="text-xs text-slate-400 pl-1">Type mode</span>
              )}

              <button
                type="submit"
                disabled={!draft.trim() || isSending || isEnding}
                className="btn-pill-ink rounded-full py-2.5 px-5 text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                Send
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
