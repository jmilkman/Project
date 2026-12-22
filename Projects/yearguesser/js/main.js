// ─── Config ──────────────────────────────────────────────────────────────────

const ROUNDS = 5;
const MAX_POINTS = 1000;
const POINTS_PER_YEAR = 100;
const FIRST_YEAR = 1960;
const LAST_YEAR = new Date().getFullYear();
const START_TIMEOUT_MS = 6000; // no playback by then → retry from EARLY_START, then offer a manual play button
const STALL_MS = 5000;         // mid-song buffering longer than this → jump back
const EARLY_START = 20;        // YouTube limits some browsers to the first minute of a video
const COVER_MS = 3300;         // keep the cover up until YouTube's start-of-video controls fade
const DAILY_EPOCH = Date.UTC(2026, 0, 1);

const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
const $ = (id) => document.getElementById(id);

const veil = $('veil');
const yearInput = $('yearInput');
const yearField = $('yearField');
const lockBtn = $('lockBtn');
const nextBtn = $('nextBtn');
const muteBtn = $('muteBtn');
const volumeEl = $('volume');
const digitEls = [...document.querySelectorAll('.digits b')];

let mode = 'free';     // 'daily' | 'free'
let queue = [];        // songs still to play; extras stand in for videos that won't load
let results = [];      // [{ id, guess, points }]
let song = null;
let phase = 'start';   // 'start' | 'loading' | 'guessing' | 'reveal' | 'end'
let player = null;
let playerReady = false;
let startTimer = null;
let stallTimer = null;
let coverTimer = null;
let confetti = null;

// ─── Storage (optional: the game works without it) ───────────────────────────

const store = {
    get(key, fallback) {
        try { return JSON.parse(localStorage.getItem(`yg-${key}`)) ?? fallback; } catch { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(`yg-${key}`, JSON.stringify(value)); } catch { /* storage blocked */ }
    },
};

// ─── Picking songs ───────────────────────────────────────────────────────────

const byId = (id) => SONGS.find(s => s.id === id);

// Local calendar day, so "today" turns over at the player's midnight.
function dayNumber() {
    const d = new Date();
    return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - DAILY_EPOCH) / 86400000);
}

function seededRandom(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffle(list, random = Math.random) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

// Split the bank into five eras so every game covers a spread of decades.
function eras() {
    const sorted = [...SONGS].sort((a, b) => a.year - b.year || (a.id < b.id ? -1 : 1));
    const size = Math.floor(sorted.length / ROUNDS);
    return Array.from({ length: ROUNDS }, (_, i) =>
        sorted.slice(i * size, i === ROUNDS - 1 ? undefined : (i + 1) * size));
}

// Everyone gets the same five on the same day, and a song can't repeat
// until its whole era has been used.
function dailyQueue(day) {
    const groups = eras();
    const cycleLength = Math.min(...groups.map(g => g.length));
    const cycle = Math.floor(day / cycleLength);
    const picks = groups.map((g, i) => shuffle(g, seededRandom(cycle * 31 + i + 1))[day % cycleLength]);
    const random = seededRandom(day + 7919);
    return [...shuffle(picks, random), ...shuffle(SONGS.filter(s => !picks.includes(s)), random)];
}

function freeQueue() {
    const recent = new Set(store.get('recent', []));
    const picks = shuffle(eras().map(g => {
        const fresh = g.filter(s => !recent.has(s.id));
        return shuffle(fresh.length ? fresh : g)[0];
    }));
    return [...picks, ...shuffle(SONGS.filter(s => !picks.includes(s)))];
}

function rememberSong(id) {
    const recent = store.get('recent', []).filter(x => x !== id);
    store.set('recent', [...recent, id].slice(-Math.floor(SONGS.length * 0.6)));
}

// ─── YouTube player ──────────────────────────────────────────────────────────

window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
        width: '100%',
        height: '100%',
        videoId: dailyQueue(dayNumber())[0].id,
        playerVars: {
            controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1,
            iv_load_policy: 3, cc_load_policy: 0, origin: location.origin,
        },
        events: {
            onReady() {
                playerReady = true;
                applyVolume();
                player.getIframe().tabIndex = -1;
                if (phase === 'loading') playSong();
            },
            onStateChange: ({ data }) => onPlayerState(data),
            onError: () => { if (song) swapSong(); },
            onAutoplayBlocked: () => { if (phase !== 'start') offerManualPlay(); },
        },
    });
};

function loadYouTube() {
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => {
        s.remove();
        if (phase === 'loading') offerManualPlay('Couldn’t reach YouTube. Check your connection or ad blocker.');
    };
    document.head.appendChild(s);
}

function onPlayerState(state) {
    if (!song || phase === 'end') return;
    clearTimeout(stallTimer);
    if (state === YT.PlayerState.PLAYING) {
        clearTimeout(startTimer);
        try { player.unloadModule('captions'); } catch { /* no captions on this video */ }
        if (!veil.classList.contains('lifted')) {
            showVeil('Listen');
            coverTimer = setTimeout(() => veil.classList.add('lifted'), COVER_MS);
        }
        if (phase === 'loading') beginGuessing();
    } else if (state === YT.PlayerState.BUFFERING) {
        if (phase !== 'loading') {
            stallTimer = setTimeout(() => player.seekTo(Math.min(song.start, EARLY_START), true), STALL_MS);
        }
    } else if (state === YT.PlayerState.PAUSED) {
        // e.g. a media key: YouTube draws its own overlay when paused, so cover it
        if (phase === 'guessing' || phase === 'reveal') offerManualPlay('Paused');
    } else if (state === YT.PlayerState.ENDED) {
        player.seekTo(song.start, true);
        player.playVideo();
    }
}

function showVeil(text) {
    clearTimeout(coverTimer);
    veil.classList.remove('lifted');
    $('veilLoading').classList.remove('hidden');
    $('veilActions').classList.add('hidden');
    $('veilText').textContent = text;
}

function offerManualPlay(text = 'Your browser held the song back.') {
    clearTimeout(startTimer);
    showVeil(text);
    $('veilActions').classList.remove('hidden');
    // Swapping only makes sense before the song has been heard
    $('veilSwap').hidden = phase !== 'loading';
}

function playSong(from = song.start) {
    showVeil('Cueing up the song');
    clearTimeout(startTimer);
    startTimer = setTimeout(() => {
        if (playerReady && from > EARLY_START) playSong(EARLY_START);
        else offerManualPlay('The song is taking a while to start.');
    }, START_TIMEOUT_MS);
    if (playerReady) player.loadVideoById({ videoId: song.id, startSeconds: from });
}

// The video is gone or can't be embedded: play the next unused song instead.
function swapSong() {
    if (phase !== 'loading') return;
    if (queue.length <= ROUNDS - results.length) {
        offerManualPlay('No songs would load. Try again later.');
        return;
    }
    // Take a spare rather than a later round's song
    queue.splice(0, 1, ...queue.splice(ROUNDS - results.length, 1));
    song = queue[0];
    playSong();
}

$('veilPlay').addEventListener('click', () => {
    if (!playerReady) {
        if (!window.YT) loadYouTube();
        showVeil('Connecting');
        startTimer = setTimeout(() => offerManualPlay('Couldn’t reach YouTube. Check your connection or ad blocker.'), START_TIMEOUT_MS);
    } else if (phase === 'loading') {
        playSong();
    } else {
        player.playVideo();
    }
});
$('veilSwap').addEventListener('click', swapSong);

// ─── Volume ──────────────────────────────────────────────────────────────────

let volume = store.get('volume', 70);
let muted = false;

function applyVolume() {
    volumeEl.value = muted ? 0 : volume;
    muteBtn.firstElementChild.textContent = muted || volume === 0 ? 'volume_off' : 'volume_up';
    muteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
    muteBtn.title = muted ? 'Unmute' : 'Mute';
    if (!playerReady) return;
    player.setVolume(volume);
    if (muted) player.mute(); else player.unMute();
}

volumeEl.addEventListener('input', () => {
    volume = Number(volumeEl.value);
    muted = false;
    store.set('volume', volume);
    applyVolume();
});
muteBtn.addEventListener('click', () => {
    muted = !muted;
    if (!muted && volume === 0) volume = 70;
    applyVolume();
});

// ─── Timeline ────────────────────────────────────────────────────────────────

const pct = (year) => ((Math.min(Math.max(year, FIRST_YEAR), LAST_YEAR) - FIRST_YEAR) / (LAST_YEAR - FIRST_YEAR)) * 100;

function buildTimeline() {
    const holder = $('tlTicks');
    for (let y = FIRST_YEAR; y <= LAST_YEAR; y++) {
        const tick = document.createElement('span');
        tick.style.left = `${pct(y)}%`;
        if (y % 10 === 0) {
            tick.className = 'decade';
            const label = document.createElement('em');
            label.style.left = `${pct(y)}%`;
            label.textContent = isNarrow() ? `’${String(y).slice(2)}` : y;
            holder.appendChild(label);
        }
        holder.appendChild(tick);
    }
}
const isNarrow = () => window.innerWidth <= 640;

function setMark(el, year) {
    el.classList.toggle('on', year !== null);
    if (year !== null) el.style.left = `${pct(year)}%`;
}

function showGap(guess, answer) {
    const gap = $('tlGap');
    gap.classList.remove('on');
    if (guess === null || guess === answer) return;
    gap.style.left = `${pct(guess)}%`;
    gap.style.width = '0';
    void gap.offsetWidth; // start the animation from the guess
    gap.classList.add('on');
    gap.style.left = `${Math.min(pct(guess), pct(answer))}%`;
    gap.style.width = `${Math.abs(pct(guess) - pct(answer))}%`;
}

// ─── Year input ──────────────────────────────────────────────────────────────

function typedYear() {
    const y = Number(yearInput.value);
    return yearInput.value.length === 4 && y >= FIRST_YEAR && y <= LAST_YEAR ? y : null;
}

function renderDigits() {
    const v = yearInput.value;
    digitEls.forEach((el, i) => {
        el.textContent = v[i] || '';
        el.classList.toggle('caret', i === Math.min(v.length, 3));
    });
    lockBtn.disabled = phase !== 'guessing' || v.length < 4;
    if (phase === 'guessing') setMark($('tlGuess'), typedYear());
}

yearInput.addEventListener('input', () => {
    yearInput.value = yearInput.value.replace(/\D/g, '').slice(0, 4);
    $('hint').textContent = '';
    renderDigits();
});
// The digits have no visible cursor, so keep editing at the end
['focus', 'click', 'keyup'].forEach(e => yearInput.addEventListener(e, () => {
    const n = yearInput.value.length;
    yearInput.setSelectionRange(n, n);
}));

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (phase === 'guessing' && /^\d$/.test(e.key) && document.activeElement !== yearInput) yearInput.focus();
});

$('guessForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (phase !== 'guessing') return;
    const guess = typedYear();
    if (guess === null) {
        yearField.classList.remove('shake');
        void yearField.offsetWidth;
        yearField.classList.add('shake');
        $('hint').textContent = `Type a year from ${FIRST_YEAR} to ${LAST_YEAR}`;
        yearInput.focus();
        return;
    }
    yearField.classList.remove('shake');
    reveal(guess);
});

// Keep the panel above the on-screen keyboard
if (window.visualViewport) {
    const vv = window.visualViewport;
    const place = () => {
        const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
        document.documentElement.style.setProperty('--kb', `${kb > 80 ? kb : 0}px`);
    };
    vv.addEventListener('resize', place);
    vv.addEventListener('scroll', place);
}

// ─── Game flow ───────────────────────────────────────────────────────────────

const pointsFor = (off) => Math.max(0, MAX_POINTS - off * POINTS_PER_YEAR);
const heat = (off) => (off <= 2 ? 'hot' : off <= 6 ? 'warm' : 'cold');
const total = () => results.reduce((sum, r) => sum + r.points, 0);
const offBy = (r) => Math.abs(r.guess - byId(r.id).year);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function show(screen) {
    ['start', 'play', 'end'].forEach(s => { $(`${s}Screen`).hidden = s !== screen; });
}

function startGame(nextMode) {
    stopConfetti();
    mode = nextMode;
    results = [];
    if (mode === 'daily') {
        const saved = todaysGame();
        queue = dailyQueue(dayNumber());
        if (saved) {
            results = saved.results;
            const used = new Set(results.map(r => r.id));
            // Drop one queue slot per finished round (a swapped-in spare replaced that slot)
            queue = queue.slice(results.length).filter(s => !used.has(s.id));
        }
        if (results.length >= ROUNDS) { finish(); return; }
    } else {
        queue = freeQueue();
    }
    show('play');
    startRound();
}

function startRound() {
    phase = 'loading';
    song = queue[0];
    yearInput.value = '';
    yearInput.disabled = false;
    $('hint').textContent = '';
    $('guessForm').hidden = false;
    $('hint').hidden = false;
    $('reveal').hidden = true;
    $('revealActions').hidden = true;
    setMark($('tlGuess'), null);
    setMark($('tlAnswer'), null);
    showGap(null);
    renderDigits();
    renderHud();
    playSong();
}

function beginGuessing() {
    phase = 'guessing';
    renderDigits();
    if (!isTouch) yearInput.focus();
}

function renderHud() {
    const current = Math.min(results.length + (phase === 'reveal' ? 0 : 1), ROUNDS);
    $('roundLabel').textContent = `Song ${current} of ${ROUNDS}`;
    $('score').textContent = total().toLocaleString('en-US');
    $('pips').innerHTML = '';
    for (let i = 0; i < ROUNDS; i++) {
        const pip = document.createElement('i');
        if (results[i]) pip.className = heat(offBy(results[i]));
        else if (i === results.length) pip.className = 'now';
        $('pips').appendChild(pip);
    }
}

function reveal(guess) {
    phase = 'reveal';
    const off = Math.abs(guess - song.year);
    const points = pointsFor(off);
    results.push({ id: song.id, guess, points });
    queue.shift();
    rememberSong(song.id);
    if (mode === 'daily') store.set('daily', { day: dayNumber(), results });

    yearInput.blur();
    yearInput.disabled = true;
    $('guessForm').hidden = true;
    $('hint').hidden = true;

    $('revealYear').textContent = song.year;
    $('revealVerdict').textContent = off === 0
        ? `Exactly right, +${points.toLocaleString('en-US')}`
        : `You said ${guess}, ${plural(off, 'year')} off, +${points}`;
    $('revealVerdict').className = `verdict ${heat(off)}`;
    $('revealSong').textContent = song.title;
    $('revealArtist').textContent = song.artist;
    $('ytLink').href = `https://www.youtube.com/watch?v=${song.id}`;
    nextBtn.textContent = results.length >= ROUNDS ? 'See results' : 'Next song';
    $('reveal').hidden = false;
    $('revealActions').hidden = false;

    setMark($('tlGuess'), guess);
    setMark($('tlAnswer'), song.year);
    showGap(guess, song.year);
    renderHud();
    nextBtn.focus({ preventScroll: true });
    if (off === 0) startConfetti();
}

nextBtn.addEventListener('click', () => {
    stopConfetti();
    if (results.length >= ROUNDS) finish(); else startRound();
});

function finish() {
    phase = 'end';
    song = null;
    [startTimer, stallTimer, coverTimer].forEach(clearTimeout);
    if (playerReady) player.stopVideo();
    veil.classList.remove('lifted');
    $('veilLoading').classList.add('hidden');

    const score = total();
    if (score > store.get('best', 0)) store.set('best', score);

    $('endMode').textContent = mode === 'daily' ? 'Today’s five. New songs at midnight.' : 'Free play';
    $('finalScore').textContent = score.toLocaleString('en-US');
    $('againBtn').textContent = mode === 'daily' ? 'Free play' : 'Play again';
    $('shareMsg').textContent = '';
    const list = $('resultList');
    list.innerHTML = '';
    results.forEach(r => {
        const s = byId(r.id);
        const off = offBy(r);
        const li = document.createElement('li');
        const cell = (cls, text, small) => {
            const el = document.createElement('div');
            el.className = cls;
            el.append(text);
            if (small) { const sm = document.createElement('small'); sm.textContent = small; el.append(sm); }
            li.append(el);
        };
        const link = document.createElement('a');
        link.href = `https://www.youtube.com/watch?v=${s.id}`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = s.title;
        cell('y', String(s.year));
        cell('s', link, s.artist);
        cell(`p ${heat(off)}`, r.points.toLocaleString('en-US'), off === 0 ? 'exact' : `you said ${r.guess}`);
        list.append(li);
    });
    show('end');
}

function todaysGame() {
    const saved = store.get('daily', null);
    const valid = saved && saved.day === dayNumber() && Array.isArray(saved.results) && saved.results.every(r => byId(r.id));
    return valid ? saved : null;
}

$('dailyBtn').addEventListener('click', () => startGame('daily'));
$('freeBtn').addEventListener('click', () => startGame('free'));
$('againBtn').addEventListener('click', () => startGame('free'));

// ─── Share ───────────────────────────────────────────────────────────────────

$('shareBtn').addEventListener('click', async () => {
    const squares = results.map(r => {
        const off = offBy(r);
        return off === 0 ? '🎯' : { hot: '🟩', warm: '🟨', cold: '🟥' }[heat(off)];
    }).join('');
    const name = mode === 'daily' ? `Year Guesser ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'Year Guesser';
    const text = `${name}\n${squares} ${total().toLocaleString('en-US')}/5,000\n${location.origin}${location.pathname}`;
    try {
        if (isTouch && navigator.share) { await navigator.share({ text }); return; }
        await navigator.clipboard.writeText(text);
        $('shareMsg').textContent = 'Copied. Paste it anywhere.';
    } catch (e) {
        if (e.name !== 'AbortError') $('shareMsg').textContent = 'Couldn’t copy the result.';
    }
});

// ─── Confetti ────────────────────────────────────────────────────────────────

function startConfetti() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    try {
        $('my-canvas').classList.add('active');
        confetti = new ConfettiGenerator({
            target: 'my-canvas', max: isTouch ? 60 : 100,
            width: window.innerWidth, height: window.innerHeight,
        });
        confetti.render();
    } catch { /* decorative only */ }
}

function stopConfetti() {
    if (confetti) { confetti.clear(); confetti = null; }
    $('my-canvas').classList.remove('active');
}

// ─── Init ────────────────────────────────────────────────────────────────────

(function init() {
    buildTimeline();
    applyVolume();
    const saved = todaysGame();
    if (saved) {
        $('dailyBtn').textContent = saved.results.length >= ROUNDS ? 'See today’s result' : 'Continue today’s five';
    }
    const best = store.get('best', 0);
    if (best) $('bestLine').textContent = `Your best: ${best.toLocaleString('en-US')}`;
    loadYouTube();
})();
