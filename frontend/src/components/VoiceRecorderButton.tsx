'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { voiceStt } from '@/lib/api';
import type { PreferredLanguage } from '@/types/nutriva';

export interface VoiceRecorderButtonProps {
  language: PreferredLanguage;
  onTranscript: (transcript: string, meta?: { speechConfigured: boolean }) => void;
  onError?: (message: string) => void;
  size?: 'md' | 'hero';
  disabled?: boolean;
  label?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getWebSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

let activeAudioPlayer: HTMLAudioElement | null = null;

/**
 * Play Azure Neural TTS base64 audio if available, otherwise fall back to browser speechSynthesis.
 */
export function speakReplyText(opts: {
  text: string;
  language: PreferredLanguage;
  audioBase64?: string | null;
  audioMimeType?: string | null;
}): void {
  if (typeof window === 'undefined' || !opts.text.trim()) return;

  if (activeAudioPlayer) {
    activeAudioPlayer.pause();
    activeAudioPlayer = null;
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }

  if (opts.audioBase64) {
    try {
      const mime = opts.audioMimeType || 'audio/mp3';
      const audio = new Audio(`data:${mime};base64,${opts.audioBase64}`);
      activeAudioPlayer = audio;
      audio.play().catch(() => {
        speakWithBrowserSynthesis(opts.text, opts.language);
      });
      return;
    } catch {
      // Fall back to speechSynthesis
    }
  }

  speakWithBrowserSynthesis(opts.text, opts.language);
}

function speakWithBrowserSynthesis(text: string, language: PreferredLanguage): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = language === 'te' ? 'te-IN' : 'en-IN';
    utterance.lang = targetLang;
    const voices = window.speechSynthesis.getVoices();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
    if (match) {
      utterance.voice = match;
    }
    utterance.rate = language === 'te' ? 0.94 : 1.0;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech synthesis unavailable
  }
}

export function VoiceRecorderButton({
  language,
  onTranscript,
  onError,
  size = 'md',
  disabled = false,
  label,
}: VoiceRecorderButtonProps) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const webSpeechTranscriptRef = useRef<string>('');

  const cleanupMedia = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const startRecording = async () => {
    if (disabled || processing || recording) return;
    webSpeechTranscriptRef.current = '';
    chunksRef.current = [];

    // Start parallel Web Speech API listener so local dev without Azure Speech key
    // gets instant zero-extra-tap fallback from the exact same utterance.
    const SpeechCtor = getWebSpeechCtor();
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.lang = language === 'te' ? 'te-IN' : 'en-IN';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = (event) => {
          const parts: string[] = [];
          for (let i = 0; i < event.results.length; i += 1) {
            const item = event.results[i];
            if (item?.[0]?.transcript) {
              parts.push(item[0].transcript);
            }
          }
          webSpeechTranscriptRef.current = parts.join(' ').trim();
        };
        recognition.onerror = () => undefined;
        recognition.start();
        recognitionRef.current = recognition;
      } catch {
        recognitionRef.current = null;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm')
            ? 'audio/webm'
            : '';
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = async () => {
          setProcessing(true);
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          cleanupMedia();

          try {
            const formData = new FormData();
            formData.append('audio', blob, 'recording.webm');
            formData.append('language', language);
            const res = await voiceStt(formData);
            const finalTranscript =
              (res.transcript || '').trim() || webSpeechTranscriptRef.current.trim();
            if (finalTranscript) {
              onTranscript(finalTranscript, { speechConfigured: res.speech_configured });
            } else {
              onError?.(
                res.speech_configured
                  ? 'No speech detected. Try speaking a bit closer to the mic.'
                  : 'Azure Speech key is not set and browser speech captured no words. Type below or try Chrome/Safari.'
              );
            }
          } catch {
            const fallback = webSpeechTranscriptRef.current.trim();
            if (fallback) {
              onTranscript(fallback, { speechConfigured: false });
            } else {
              onError?.('Unable to transcribe audio right now. Please type or try again.');
            }
          } finally {
            setProcessing(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        return;
      } catch {
        // Microphone MediaRecorder denied or unavailable; rely on Web Speech if running
        if (recognitionRef.current) {
          setRecording(true);
          return;
        }
        cleanupMedia();
        onError?.('Microphone permission denied or unavailable on this browser.');
        return;
      }
    }

    if (recognitionRef.current) {
      setRecording(true);
    } else {
      onError?.('Voice recording is not supported in this browser.');
    }
  };

  const stopRecording = () => {
    if (!recording) return;
    setRecording(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      return;
    }

    // Web-speech-only fallback stop
    const captured = webSpeechTranscriptRef.current.trim();
    cleanupMedia();
    if (captured) {
      onTranscript(captured, { speechConfigured: false });
    } else {
      onError?.('No speech captured. Please try again.');
    }
  };

  const isHero = size === 'hero';
  const idleLabel =
    label ||
    (language === 'te'
      ? 'మాట్లాడటానికి నొక్కండి'
      : language === 'tenglish'
        ? 'Tap to speak (Tenglish)'
        : 'Tap to speak');

  return (
    <div className="relative inline-flex items-center">
      {/* Composite-only scale ring when recording */}
      {recording ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-accent-voice/30"
          style={{
            transform: 'scale(1.16)',
            transition: 'transform 200ms cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        />
      ) : null}

      <button
        type="button"
        disabled={disabled || processing}
        onClick={recording ? stopRecording : startRecording}
        aria-pressed={recording}
        aria-label={recording ? 'Stop voice recording' : idleLabel}
        className={`relative z-10 inline-flex items-center justify-center gap-2.5 rounded-full font-semibold active:scale-[0.96] transition-transform duration-150 ease-out disabled:opacity-60 ${
          isHero
            ? 'min-h-[64px] w-full px-6 text-lg'
            : 'min-h-[44px] px-4 text-sm'
        } ${
          recording
            ? 'bg-accent-crimson text-white'
            : 'bg-accent-voice text-accent-onPrimary'
        }`}
      >
        {processing ? (
          <Loader2 className="h-5 w-5 animate-spin" strokeWidth={2} aria-hidden="true" />
        ) : recording ? (
          <Square className="h-4 w-4 fill-current" strokeWidth={2} aria-hidden="true" />
        ) : (
          <Mic className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
        )}
        <span>
          {processing ? 'Transcribing…' : recording ? 'Stop recording' : idleLabel}
        </span>
      </button>
    </div>
  );
}
