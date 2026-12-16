import { useCallback, useEffect, useRef, useState } from 'react';

const PREFERRED_FEMALE_PATTERNS = [
  'aria',
  'jenny',
  'neerja',
  'sonia',
  'ava',
  'emma',
  'google uk english female',
  'google us english',
  'zira',
  'heera',
  'hazel',
  'samantha',
  'victoria',
  'veena',
  'karen',
  'tessa',
  'moira',
  'female',
  'woman',
];

const MALE_PATTERNS = [
  'david',
  'mark',
  'george',
  'ravi',
  'prabhat',
  'ryan',
  'guy',
  'andrew',
  'brian',
  'christopher',
  'eric',
  'roger',
  'steffan',
  'daniel',
  'alex',
  'male',
];

function scoreVoice(voice) {
  const name = String(voice.name || '').toLowerCase();
  const lang = String(voice.lang || '').toLowerCase();
  if (!lang.startsWith('en')) return -100;
  if (MALE_PATTERNS.some((m) => name.includes(m))) return -50;

  let score = 0;
  if (name.includes('natural') || name.includes('online')) score += 40;
  if (name.includes('google')) score += 25;

  const idx = PREFERRED_FEMALE_PATTERNS.findIndex((p) => name.includes(p));
  if (idx !== -1) {
    score += 100 - idx * 3;
  }
  if (lang === 'en-in' || lang === 'en-us' || lang === 'en-gb') score += 5;
  return score;
}

export function pickSweetFemaleVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const sorted = [...voices].sort((a, b) => scoreVoice(b) - scoreVoice(a));
  return sorted[0] || voices[0];
}

function cleanSpeechText(raw) {
  return String(raw || '')
    .replace(/[*_`#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useSpeechAssistant() {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speechError, setSpeechError] = useState('');
  const [voices, setVoices] = useState([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const recognitionRef = useRef(null);

  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  const isRecognitionSupported = Boolean(SpeechRecognition);
  const isSynthesisSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!isSynthesisSupported) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      const englishVoices = list.filter((v) => String(v.lang || '').toLowerCase().startsWith('en'));
      const available = englishVoices.length > 0 ? englishVoices : list;
      setVoices(available);

      setSelectedVoiceURI((prev) => {
        if (prev && available.some((v) => v.voiceURI === prev)) return prev;
        const best = pickSweetFemaleVoice(available);
        return best ? best.voiceURI : '';
      });
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, [isSynthesisSupported]);

  const startListening = useCallback(
    (onTranscript) => {
      setSpeechError('');
      if (!SpeechRecognition) {
        setSpeechError('Voice recognition is not supported in this browser. Please use Chrome or Edge, or type below.');
        return;
      }

      try {
        const recognition = new SpeechRecognition();
        recognition.lang = 'en-US';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => setListening(true);
        recognition.onend = () => setListening(false);
        recognition.onerror = (event) => {
          setListening(false);
          if (event.error === 'not-allowed') {
            setSpeechError('Microphone permission denied. Please allow microphone access or type your question.');
          } else {
            setSpeechError(`Speech error: ${event.error}. You can type your message instead.`);
          }
        };
        recognition.onresult = (event) => {
          const transcript = event.results?.[0]?.[0]?.transcript || '';
          if (transcript && onTranscript) {
            onTranscript(transcript);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        setListening(false);
        setSpeechError(err.message || 'Could not start microphone.');
      }
    },
    [SpeechRecognition]
  );

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setListening(false);
  }, []);

  const speakText = useCallback(
    (text) => {
      if (!isSynthesisSupported || !text) return;
      const cleaned = cleanSpeechText(text);
      if (!cleaned) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);

      const allVoices = window.speechSynthesis.getVoices() || voices;
      const activeVoice =
        allVoices.find((v) => v.voiceURI === selectedVoiceURI) ||
        pickSweetFemaleVoice(allVoices);

      if (activeVoice) {
        utterance.voice = activeVoice;
        utterance.lang = activeVoice.lang || 'en-US';
      }

      const isNatural = String(activeVoice?.name || '').toLowerCase().includes('natural');
      utterance.pitch = isNatural ? 1.08 : 1.16;
      utterance.rate = 0.96;
      utterance.volume = 1;

      utterance.onstart = () => setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [isSynthesisSupported, selectedVoiceURI, voices]
  );

  const stopSpeaking = useCallback(() => {
    if (isSynthesisSupported) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, [isSynthesisSupported]);

  return {
    listening,
    speaking,
    speechError,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    isRecognitionSupported,
    isSynthesisSupported,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  };
}
