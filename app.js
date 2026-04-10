// ============================================================
// State
// ============================================================
const DEFAULT_MODEL = 'gemini-2.5-pro-preview-tts';
const STORAGE_KEYS = {
    apiKey: 'gemini_tts_api_key',
    model: 'gemini_tts_model',
    voices: 'gemini_tts_voices',
    sysInstruction: 'gemini_tts_sys_instruction'
};

const DEFAULT_VOICES = [
    { name: 'Zephyr', desc: 'Bright', rank: 1 },
    { name: 'Puck', desc: 'Upbeat', rank: 2 },
    { name: 'Charon', desc: 'Informative', rank: 3 },
    { name: 'Kore', desc: 'Firm', rank: 4 },
    { name: 'Fenrir', desc: 'Excitable', rank: 5 },
    { name: 'Leda', desc: 'Youthful', rank: 6 },
    { name: 'Orus', desc: 'Firm', rank: 7 },
    { name: 'Aoede', desc: 'Breezy', rank: 8 },
    { name: '', desc: '', rank: null },
    { name: '', desc: '', rank: null }
];

let voices = [];
let logEntries = [];
let audioContext = null;
let audioBuffer = null;
let audioSource = null;
let isPlaying = false;
let playStartTime = 0;
let playOffset = 0;
let wavBlob = null;
let animFrameId = null;

// ============================================================
// Init
// ============================================================
function init() {
    const savedKey = localStorage.getItem(STORAGE_KEYS.apiKey);
    if (savedKey) document.getElementById('apiKey').value = savedKey;

    const savedModel = localStorage.getItem(STORAGE_KEYS.model);
    document.getElementById('modelName').value = savedModel || DEFAULT_MODEL;

    const savedSys = localStorage.getItem(STORAGE_KEYS.sysInstruction);
    if (savedSys) document.getElementById('sysInstruction').value = savedSys;

    const savedVoices = localStorage.getItem(STORAGE_KEYS.voices);
    if (savedVoices) {
        try {
            voices = JSON.parse(savedVoices);
            voices.forEach((v, i) => {
                if (v.rank === undefined) v.rank = v.name ? (i + 1) : null;
            });
        } catch (e) {
            voices = JSON.parse(JSON.stringify(DEFAULT_VOICES));
        }
    } else {
        voices = JSON.parse(JSON.stringify(DEFAULT_VOICES));
    }

    while (voices.length < 10) voices.push({ name: '', desc: '', rank: null });
    populateVoiceSelect();
    updateCharCount();
    setStatus('ready', 'Ready');
    log('info', 'App initialized');

    // Register Service Worker for PWA
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
            .then(reg => log('info', 'PWA Service Worker registered'))
            .catch(err => log('warn', 'SW registration skipped'));
    }
}

// ============================================================
// API Key & Config
// ============================================================
function toggleKeyVis() {
    const inp = document.getElementById('apiKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
}

function saveApiConfig() {
    const key = document.getElementById('apiKey').value.trim();
    const model = document.getElementById('modelName').value.trim() || DEFAULT_MODEL;
    if (key) {
        localStorage.setItem(STORAGE_KEYS.apiKey, key);
        log('success', 'API Key saved');
    }
    localStorage.setItem(STORAGE_KEYS.model, model);
    document.getElementById('modelName').value = model;
    log('success', `Model saved: ${model}`);
    setStatus('ready', 'Config saved');
}

function clearApiKey() {
    document.getElementById('apiKey').value = '';
    localStorage.removeItem(STORAGE_KEYS.apiKey);
    log('warn', 'API Key cleared');
    setStatus('ready', 'API Key cleared');
}

// ============================================================
// Text & Preview
// ============================================================
function clearText() {
    document.getElementById('ttsText').value = '';
    updateCharCount();
    updatePreview();
    log('info', 'Text cleared');
}

function updateCharCount() {
    const text = document.getElementById('ttsText').value;
    document.getElementById('charCount').textContent = `${text.length} chars`;
}

function buildMergedText() {
    const sys = document.getElementById('sysInstruction').value.trim();
    const text = document.getElementById('ttsText').value.trim();
    if (sys && text) return sys + '\n\n' + text;
    if (text) return text;
    return '';
}

function updatePreview() {
    const previewEl = document.getElementById('mergedPreview');
    if (!previewEl.classList.contains('active')) return;
    renderPreview();
}

function renderPreview() {
    const sys = document.getElementById('sysInstruction').value.trim();
    const text = document.getElementById('ttsText').value.trim();
    const previewEl = document.getElementById('mergedPreview');
    let html = '';
    if (sys) html += '<span class="sys-part">' + escapeHtml(sys) + '</span>';
    if (sys && text) html += '\n\n';
    if (text) html += '<span class="text-part">' + escapeHtml(text) + '</span>';
    if (!html) html = '<span style="color:#555;">(ยังไม่มีข้อความ)</span>';
    previewEl.innerHTML = html;
}

function togglePreview() {
    const previewEl = document.getElementById('mergedPreview');
    previewEl.classList.toggle('active');
    if (previewEl.classList.contains('active')) renderPreview();
}

// ============================================================
// Voice Management — with Rank sorting
// ============================================================
function populateVoiceSelect() {
    const sel = document.getElementById('voiceSelect');
    const prevValue = sel.value;
    sel.innerHTML = '';

    const validVoices = voices
        .map((v, i) => ({ ...v, originalIndex: i }))
        .filter(v => v.name);

    validVoices.sort((a, b) => {
        const aRank = (a.rank !== null && a.rank !== undefined && a.rank !== '') ? Number(a.rank) : Infinity;
        const bRank = (b.rank !== null && b.rank !== undefined && b.rank !== '') ? Number(b.rank) : Infinity;
        if (aRank !== bRank) return aRank - bRank;
        return a.originalIndex - b.originalIndex;
    });

    validVoices.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v.name;
        const rankLabel = (v.rank !== null && v.rank !== undefined && v.rank !== '') ? `#${v.rank}` : '-';
        opt.textContent = `${rankLabel} ${v.name}${v.desc ? ' — ' + v.desc : ''}`;
        sel.appendChild(opt);
    });

    if (prevValue && [...sel.options].some(o => o.value === prevValue)) {
        sel.value = prevValue;
    }
}

function openVoiceEditor() {
    const container = document.getElementById('voiceSlots');
    container.innerHTML = '';
    voices.forEach((v, i) => {
        const div = document.createElement('div');
        div.className = 'voice-slot';
        const rankVal = (v.rank !== null && v.rank !== undefined) ? v.rank : '';
        div.innerHTML = `
            <input type="number" class="slot-rank" id="vRank${i}" value="${rankVal}" placeholder="-" min="1" max="99">
            <input type="text" id="vName${i}" value="${v.name}" placeholder="Voice name">
            <input type="text" id="vDesc${i}" value="${v.desc}" placeholder="Description" class="slot-desc">
        `;
        container.appendChild(div);
    });
    document.getElementById('voiceModal').classList.add('active');
}

function closeVoiceEditor() {
    document.getElementById('voiceModal').classList.remove('active');
}

function saveVoices() {
    for (let i = 0; i < 10; i++) {
        const rankVal = document.getElementById(`vRank${i}`).value.trim();
        voices[i] = {
            name: document.getElementById(`vName${i}`).value.trim(),
            desc: document.getElementById(`vDesc${i}`).value.trim(),
            rank: rankVal !== '' ? parseInt(rankVal) : null
        };
    }
    localStorage.setItem(STORAGE_KEYS.voices, JSON.stringify(voices));
    populateVoiceSelect();
    closeVoiceEditor();
    log('success', 'Voice slots saved (sorted by rank)');
}

// ============================================================
// Generate TTS
// ============================================================
async function generateTTS() {
    const apiKey = document.getElementById('apiKey').value.trim();
    const model = document.getElementById('modelName').value.trim() || DEFAULT_MODEL;
    const text = document.getElementById('ttsText').value.trim();
    const voiceName = document.getElementById('voiceSelect').value;

    if (!apiKey) { setStatus('error', 'API Key is required'); log('error', 'Generate failed: No API Key'); return; }
    if (!text) { setStatus('error', 'Text is required'); log('error', 'Generate failed: No text'); return; }
    if (!voiceName) { setStatus('error', 'Please select a voice'); log('error', 'Generate failed: No voice selected'); return; }

    const sysVal = document.getElementById('sysInstruction').value.trim();
    localStorage.setItem(STORAGE_KEYS.sysInstruction, sysVal);

    const mergedText = buildMergedText();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const body = {
        contents: [{ parts: [{ text: mergedText }] }],
        generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: voiceName }
                }
            }
        }
    };

    log('info', 'Generating TTS...');
    log('info', `Model: ${model} | Voice: ${voiceName}`);
    if (sysVal) log('info', `System: "${sysVal.substring(0, 80)}${sysVal.length > 80 ? '...' : ''}"`);
    log('info', `Text: "${text.substring(0, 80)}${text.length > 80 ? '...' : ''}"`);
    log('info', `Merged length: ${mergedText.length} chars`);

    const btn = document.getElementById('generateBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Generating...';
    setStatus('loading', 'Generating audio...');

    const startTime = performance.now();

    try {
        const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });

        const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);

        if (!resp.ok) {
            const errData = await resp.json().catch(() => null);
            const errMsg = errData?.error?.message || `HTTP ${resp.status}`;
            throw new Error(errMsg);
        }

        const data = await resp.json();
        log('success', `Response received in ${elapsed}s`);

        const candidate = data.candidates?.[0];
        if (!candidate) throw new Error('No candidates in response');

        const part = candidate.content?.parts?.[0];
        if (!part?.inlineData?.data) throw new Error('No audio data in response');

        const mimeType = part.inlineData.mimeType || '';
        const audioBase64 = part.inlineData.data;
        log('info', `Audio format: ${mimeType}`);

        let sampleRate = 24000;
        const rateMatch = mimeType.match(/rate=(\d+)/);
        if (rateMatch) sampleRate = parseInt(rateMatch[1]);
        log('info', `Sample rate: ${sampleRate} Hz`);

        const usage = data.usageMetadata;
        if (usage) {
            const tokenStr = `Prompt: ${usage.promptTokenCount || 0} | Audio: ${usage.candidatesTokenCount || 0} | Total: ${usage.totalTokenCount || 0}`;
            document.getElementById('tokenInfo').textContent = tokenStr;
            log('info', `Tokens — ${tokenStr}`);
        }

        const binaryStr = atob(audioBase64);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
        log('info', `Audio data decoded: ${(bytes.length / 1024).toFixed(1)} KB`);

        wavBlob = createWavBlob(bytes, sampleRate);
        log('success', `WAV file created: ${(wavBlob.size / 1024).toFixed(1)} KB`);

        await loadAudioForPlayback(wavBlob);
        document.getElementById('audioCard').style.display = 'block';
        setStatus('ready', `✅ Audio generated (${elapsed}s)`);
        log('success', 'Audio ready for playback');

    } catch (err) {
        setStatus('error', 'Generation failed');
        log('error', `Error: ${err.message}`);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '🚀 Generate TTS';
    }
}

// ============================================================
// WAV File Creation
// ============================================================
function createWavBlob(pcmData, sampleRate) {
    const numChannels = 1, bitsPerSample = 16;
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);
    const dataSize = pcmData.length, headerSize = 44;
    const buffer = new ArrayBuffer(headerSize + dataSize);
    const view = new DataView(buffer);

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);
    new Uint8Array(buffer).set(pcmData, headerSize);

    return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view, offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
}

// ============================================================
// Audio Playback
// ============================================================
async function loadAudioForPlayback(blob) {
    if (!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const arrayBuf = await blob.arrayBuffer();
    audioBuffer = await audioContext.decodeAudioData(arrayBuf);
    stopAudio();
    updateTimeDisplay(0, audioBuffer.duration);
    document.getElementById('progressFill').style.width = '0%';
}

function togglePlay() { if (isPlaying) pauseAudio(); else playAudio(); }

function playAudio() {
    if (!audioBuffer) return;
    if (audioContext.state === 'suspended') audioContext.resume();
    audioSource = audioContext.createBufferSource();
    audioSource.buffer = audioBuffer;
    audioSource.connect(audioContext.destination);
    audioSource.onended = () => {
        if (isPlaying) {
            const elapsed = audioContext.currentTime - playStartTime + playOffset;
            if (elapsed >= audioBuffer.duration - 0.1) stopAudio();
        }
    };
    audioSource.start(0, playOffset);
    playStartTime = audioContext.currentTime;
    isPlaying = true;
    document.getElementById('playBtn').textContent = '⏸️';
    updateProgress();
}

function pauseAudio() {
    if (!isPlaying) return;
    playOffset += audioContext.currentTime - playStartTime;
    audioSource?.stop();
    isPlaying = false;
    document.getElementById('playBtn').textContent = '▶️';
    cancelAnimationFrame(animFrameId);
}

function stopAudio() {
    if (audioSource && isPlaying) { try { audioSource.stop(); } catch (e) { } }
    isPlaying = false;
    playOffset = 0;
    document.getElementById('playBtn').textContent = '▶️';
    document.getElementById('progressFill').style.width = '0%';
    cancelAnimationFrame(animFrameId);
    if (audioBuffer) updateTimeDisplay(0, audioBuffer.duration);
}

function seekAudio(e) {
    if (!audioBuffer) return;
    const bar = document.getElementById('progressBar');
    const rect = bar.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const newTime = pct * audioBuffer.duration;
    const wasPlaying = isPlaying;
    if (wasPlaying) { try { audioSource.stop(); } catch (e) { } isPlaying = false; cancelAnimationFrame(animFrameId); }
    playOffset = newTime;
    document.getElementById('progressFill').style.width = (pct * 100) + '%';
    updateTimeDisplay(newTime, audioBuffer.duration);
    if (wasPlaying) playAudio();
}

function updateProgress() {
    if (!isPlaying || !audioBuffer) return;
    const elapsed = audioContext.currentTime - playStartTime + playOffset;
    const pct = Math.min(1, elapsed / audioBuffer.duration);
    document.getElementById('progressFill').style.width = (pct * 100) + '%';
    updateTimeDisplay(elapsed, audioBuffer.duration);
    if (pct >= 1) { stopAudio(); return; }
    animFrameId = requestAnimationFrame(updateProgress);
}

function updateTimeDisplay(current, total) {
    document.getElementById('currentTime').textContent = formatTime(current);
    document.getElementById('totalTime').textContent = formatTime(total);
}

function formatTime(sec) {
    if (!isFinite(sec)) return '0:00';
    return `${Math.floor(sec / 60)}:${Math.floor(sec % 60).toString().padStart(2, '0')}`;
}

// ============================================================
// Download WAV
// ============================================================
function downloadWav() {
    if (!wavBlob) { log('warn', 'No audio to download'); return; }
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const voiceName = document.getElementById('voiceSelect').value || 'tts';
    const filename = `gemini-tts-${voiceName}-${timestamp}.wav`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(wavBlob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    log('success', `Downloaded: ${filename}`);
}

// ============================================================
// Status
// ============================================================
function setStatus(type, text) {
    const dot = document.getElementById('statusDot');
    const txt = document.getElementById('statusText');
    dot.className = 'status-dot';
    if (type === 'ready') dot.classList.add('ready');
    else if (type === 'loading') dot.classList.add('loading');
    else if (type === 'error') dot.classList.add('error');
    txt.textContent = text;
}

// ============================================================
// Log
// ============================================================
function log(level, message) {
    const now = new Date();
    const ts = now.toLocaleTimeString('en-GB', { hour12: false }) + '.' + now.getMilliseconds().toString().padStart(3, '0');
    logEntries.push({ time: ts, level, message, fullTime: now.toISOString() });
    const panel = document.getElementById('logPanel');
    const div = document.createElement('div');
    div.className = 'log-entry';
    div.innerHTML = `<span class="log-time">[${ts}]</span> <span class="log-${level}">${escapeHtml(message)}</span>`;
    panel.appendChild(div);
    panel.scrollTop = panel.scrollHeight;
}

function clearLog() {
    logEntries = [];
    document.getElementById('logPanel').innerHTML = '';
    log('info', 'Log cleared');
}

function exportLog() {
    if (logEntries.length === 0) { log('warn', 'No log entries to export'); return; }
    const lines = logEntries.map(e => `[${e.fullTime}] [${e.level.toUpperCase()}] ${e.message}`);
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `gemini-tts-log-${timestamp}.log`;
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    log('success', `Log exported: ${filename}`);
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// ============================================================
// Start
// ============================================================
init();