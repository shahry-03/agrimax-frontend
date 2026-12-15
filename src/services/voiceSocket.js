/**
 * Voice WebSocket Client for continuous streaming audio interaction.
 * Connects to /ws/voice/stream on AgriMax backend.
 */

function resolveWsStreamUrl() {
  const explicitWs = (import.meta.env.VITE_WS_BASE_URL || '').trim().replace(/\/+$/, '');
  if (explicitWs) return `${explicitWs}/ws/voice/stream`;
  const apiBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (apiBase) return `${apiBase.replace(/^http/i, 'ws')}/ws/voice/stream`;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin.replace(/^http/i, 'ws')}/ws/voice/stream`;
  }
  return 'ws://localhost:8080/ws/voice/stream';
}

const WS_STREAM_URL = resolveWsStreamUrl();

export class VoiceWebSocketClient {
  constructor({ onConnected, onStateChange, onResponse, onError, onSessionEnd } = {}) {
    this.url = WS_STREAM_URL;
    this.ws = null;
    this.state = 'DISCONNECTED'; // DISCONNECTED | CONNECTING | CONNECTED | ENDED
    this.onConnected = onConnected || (() => {});
    this.onStateChange = onStateChange || (() => {});
    this.onResponse = onResponse || (() => {});
    this.onError = onError || (() => {});
    this.onSessionEnd = onSessionEnd || (() => {});
  }

  isConnected() {
    return Boolean(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  connect() {
    return new Promise((resolve, reject) => {
      try {
        this.state = 'CONNECTING';
        this.ws = new WebSocket(this.url);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
          this.state = 'CONNECTED';
          resolve();
        };

        this.ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            this.handleMessage(data);
          } catch (e) {
            console.error('[VoiceWS] Failed to parse message:', e);
          }
        };

        this.ws.onerror = (err) => {
          console.warn('[VoiceWS] WebSocket error:', err);
          this.onError(err);
          reject(err);
        };

        this.ws.onclose = () => {
          this.state = 'DISCONNECTED';
          this.onStateChange('DISCONNECTED');
        };
      } catch (err) {
        this.state = 'DISCONNECTED';
        reject(err);
      }
    });
  }

  handleMessage(msg) {
    switch (msg.type) {
      case 'connected':
        this.onConnected(msg);
        break;
      case 'state':
        this.onStateChange(msg.state);
        break;
      case 'response':
        this.onResponse(msg);
        break;
      case 'error':
        this.onError(msg);
        break;
      case 'session_ended':
        this.state = 'ENDED';
        this.onSessionEnd(msg);
        this.disconnect();
        break;
      default:
        break;
    }
  }

  startSession({ sessionId, languageHint = null, token = null, continuous = false } = {}) {
    if (!this.isConnected()) return;
    const payload = {
      type: continuous ? 'start_continuous' : 'start',
      sessionId,
      token: token || localStorage.getItem('agrimax_token') || null,
    };
    if (languageHint && typeof languageHint === 'string' && languageHint.trim()) {
      payload.languageHint = languageHint.trim();
    }
    this.ws.send(JSON.stringify(payload));
  }

  sendAudioChunk(arrayBufferOrUint8Array) {
    if (!this.isConnected()) return;
    this.ws.send(arrayBufferOrUint8Array);
  }

  finishUtterance(mimeType = 'audio/webm', continuous = false) {
    if (!this.isConnected()) return;
    this.ws.send(
      JSON.stringify({
        type: continuous ? 'utterance_end' : 'audio_end',
        mimeType,
      })
    );
  }

  notifyPlaybackDone() {
    if (!this.isConnected()) return;
    this.ws.send(JSON.stringify({ type: 'playback_done' }));
  }

  interrupt() {
    if (!this.isConnected()) return;
    this.ws.send(JSON.stringify({ type: 'interrupt' }));
  }

  cancelDialog() {
    if (!this.isConnected()) return;
    this.ws.send(JSON.stringify({ type: 'cancel' }));
  }

  stopListening() {
    if (!this.isConnected()) return;
    this.ws.send(JSON.stringify({ type: 'stop' }));
  }

  disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.state = 'DISCONNECTED';
  }
}

export default VoiceWebSocketClient;
