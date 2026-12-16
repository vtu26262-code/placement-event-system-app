import { useState } from 'react';
import { Bot, Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import DashboardLayout from '../layouts/DashboardLayout';
import api from '../services/api';
import { useSpeechAssistant } from '../hooks/useSpeechAssistant';

const QUICK_PROMPTS = [
  'Which upcoming placement drives am I eligible for?',
  'What college events are happening soon?',
  'What is my current attendance status?',
  'How do I mark QR and GPS attendance?',
];

export default function AiAssistantPage() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content:
        'Hello! I am your Veltech University Claude AI Assistant. Ask me about upcoming placement drives, eligibility criteria, campus events, or your attendance — by typing or using the microphone button!',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [aiMode, setAiMode] = useState('');

  const {
    listening,
    speaking,
    speechError,
    voices,
    selectedVoiceURI,
    setSelectedVoiceURI,
    isRecognitionSupported,
    startListening,
    stopListening,
    speakText,
    stopSpeaking,
  } = useSpeechAssistant();

  const sendMessage = async (textToSend) => {
    const clean = String(textToSend || '').trim();
    if (!clean || sending) return;

    const updated = [...messages, { role: 'user', content: clean }];
    setMessages(updated);
    setInput('');
    setSending(true);

    try {
      const res = await api.post('/ai/chat', {
        message: clean,
        history: updated.slice(-8),
      });
      const reply = res.data.reply;
      setAiMode(res.data.mode || '');
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
      if (autoSpeak) {
        speakText(reply);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: err.response?.data?.message || 'Unable to reach AI assistant right now.' },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleVoiceClick = () => {
    if (listening) {
      stopListening();
      return;
    }
    startListening((transcript) => {
      setInput(transcript);
      sendMessage(transcript);
    });
  };

  return (
    <DashboardLayout title="Claude AI & Voice Assistant">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Bot size={20} color="var(--accent)" />
            <strong>Veltech University Assistant</strong>
            {aiMode && (
              <span className="badge badge-info">
                Mode: {aiMode === 'claude' ? 'Claude AI Live' : 'Mock AI Mode'}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            {voices.length > 0 && (
              <select
                className="select"
                style={{ width: 'auto', maxWidth: 230, padding: '0.35rem 0.6rem', fontSize: '0.82rem' }}
                value={selectedVoiceURI}
                onChange={(e) => setSelectedVoiceURI(e.target.value)}
                aria-label="Assistant Voice"
              >
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => speakText('Hi there! I am your Veltech University assistant. How can I help you today?')}
            >
              Test Voice
            </button>
            <button
              type="button"
              className={`btn btn-sm ${autoSpeak ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => {
                if (speaking) stopSpeaking();
                setAutoSpeak((v) => !v);
              }}
            >
              {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {autoSpeak ? 'Read Aloud: ON' : 'Read Aloud: OFF'}
            </button>
          </div>
        </div>

        {speechError && <div className="alert alert-info">{speechError}</div>}

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => sendMessage(qp)}
            >
              {qp}
            </button>
          ))}
        </div>

        <div className="chat-box">
          <div className="chat-messages">
            {messages.map((m, i) => (
              <div key={i} className={`chat-bubble ${m.role}`}>
                {m.content}
              </div>
            ))}
            {sending && <div className="chat-bubble assistant">Thinking...</div>}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            style={{ display: 'flex', gap: '0.6rem' }}
          >
            <button
              type="button"
              className={`btn ${listening ? 'btn-danger mic-pulse' : 'btn-secondary'}`}
              onClick={handleVoiceClick}
              title={isRecognitionSupported ? 'Ask using your voice' : 'Speech recognition unsupported in this browser'}
            >
              {listening ? <MicOff size={18} /> : <Mic size={18} />}
              {listening ? 'Listening...' : 'Speak'}
            </button>

            <input
              className="input"
              placeholder="Ask about placements, events, eligibility, or attendance..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />

            <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
              <Send size={16} /> Send
            </button>
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
