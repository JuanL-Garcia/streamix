import { PlaybackSync } from './playback-sync.js';
import Hls from 'hls.js';

const form = document.querySelector('#player-form');
const videoIdInput = document.querySelector('#video-id');
const tokenInput = document.querySelector('#access-token');
const video = document.querySelector('#player');
const status = document.querySelector('#status');
const position = document.querySelector('#position');
const audioSelect = document.querySelector('#audio-track');
const subtitleSelect = document.querySelector('#subtitle-track');
const clearButton = document.querySelector('#clear-player');
const backwardButton = document.querySelector('#backward');
const forwardButton = document.querySelector('#forward');

const savedProgress = document.querySelector('#saved-progress');
const saveStatus = document.querySelector('#save-status');
const liveStatus = document.querySelector('#live-status');

let progressSync = null;
let mediaDescriptor = null;
let progressReady = false;
let saveInterval = null;

let hls = null;
let descriptorRequest = null;
let generation = 0;

function showStatus(message, error = false){
    status.textContent = message;
    status.dataset.error = String(error);
}

function formatTime(seconds){
    if(!Number.isFinite(seconds) || seconds < 0){
        return '00:00';
    }

    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainder = total % 60;

    const parts = [
        String(minutes).padStart(2, '0'),
        String(remainder).padStart(2, '0'),
    ];

    if(hours > 0){
        parts.unshift(String(hours).padStart(2, '0'));
    }

    return parts.join(':');
}

function persistentTrackId(track, type) {
    if (!track || !mediaDescriptor) {
        return null;
    }

    const value = track.url || track.attrs?.URI;

    if (typeof value !== 'string' || value === '') {
        throw new Error('No se pudo identificar la pista seleccionada.');
    }

    const url = new URL(value, window.location.origin);

    if (url.origin !== window.location.origin) {
        throw new Error('La pista seleccionada tiene una URL inválida.');
    }

    const match = url.pathname.match(
        /\/(?:tracks|subtitles)\/([1-9][0-9]*)\//
    );

    const id = match ? Number(match[1]) : null;

    const available = type === 'audio'
        ? mediaDescriptor.audioTracks
        : mediaDescriptor.subtitleTracks;

    if (
        !Number.isSafeInteger(id)
        || !available.some((item) => item.id === id)
    ) {
        throw new Error('La pista no pertenece al descriptor actual.');
    }

    return id;
}

function currentSnapshot() {
    if (
        !progressReady
        || !hls
        || !Number.isFinite(video.currentTime)
    ) {
        return null;
    }

    const audio = hls.audioTracks[hls.audioTrack] ?? null;

    const subtitlesEnabled =
        hls.subtitleDisplay && hls.subtitleTrack >= 0;

    const subtitle = subtitlesEnabled
        ? hls.subtitleTracks[hls.subtitleTrack] ?? null
        : null;

    return {
        positionSeconds: Math.max(0, Math.floor(video.currentTime)),
        completed: video.ended,
        audioTrackId: persistentTrackId(audio, 'audio'),
        subtitleTrackId: persistentTrackId(subtitle, 'subtitle'),
        subtitlesEnabled,
    };
}

function saveLocalProgress() {
    if (!progressSync || !progressReady) {
        return;
    }

    try {
        progressSync.queue(currentSnapshot());
    } catch (error) {
        saveStatus.textContent = error.message;
    }
}

function showSavedState(state) {
    const origin =
        state.lastSessionPublicId === progressSync?.sessionId
            ? 'esta sesión'
            : 'otra sesión o un guardado anterior';

    const preferences = state.preferences ?? {};

    const audio = mediaDescriptor?.audioTracks?.find(
        (track) => track.id === preferences.audioTrackId
    );

    const subtitle = mediaDescriptor?.subtitleTracks?.find(
        (track) => track.id === preferences.subtitleTrackId
    );

    const audioLabel = audio
        ? `${audio.label || audio.locale} (ID ${audio.id})`
        : 'Sin selección guardada';

    const subtitleLabel = preferences.subtitlesEnabled
        ? (
            subtitle
                ? `${subtitle.label || subtitle.locale} (ID ${subtitle.id})`
                : 'Activados, sin pista seleccionada'
        )
        : 'Desactivados';

    savedProgress.textContent = [
        `Guardado: ${formatTime(state.positionSeconds)}`,
        `Revisión: ${state.revision}`,
        `Completado: ${state.completed ? 'sí' : 'no'}`,
        `Audio: ${audioLabel}`,
        `Subtítulos: ${subtitleLabel}`,
        `Origen: ${origin}`,
    ].join(' · ');
}

function restorePreferences(player, preferences) {
    const audioIndex = player.audioTracks.findIndex(
        (track) => persistentTrackId(track, 'audio')
            === preferences.audioTrackId
    );

    if (audioIndex >= 0) {
        player.audioTrack = audioIndex;
    }

    let subtitleIndex = player.subtitleTracks.findIndex(
        (track) => persistentTrackId(track, 'subtitle')
            === preferences.subtitleTrackId
    );

    if (subtitleIndex < 0 && preferences.subtitlesEnabled) {
        subtitleIndex = player.subtitleTracks.findIndex(
            (track) => track.default
        );
    }

    if (preferences.subtitlesEnabled && subtitleIndex >= 0) {
        player.subtitleDisplay = true;
        player.subtitleTrack = subtitleIndex;
    } else {
        player.subtitleDisplay = false;
        player.subtitleTrack = -1;
    }

    refreshTrackSelectors(player);
}

function enableProgressSaving(player, sync, state) {
    const finish = () => {
        if (hls !== player || progressSync !== sync || sync.closed) {
            return;
        }

        progressReady = true;
        video.controls = true;

        clearInterval(saveInterval);

        saveInterval = setInterval(() => {
            if (!video.paused && !video.ended) {
                saveLocalProgress();
            }
        }, 15_000);

        showStatus('Progreso restaurado. Puedes reproducir el video.');
    };

    if (!Number.isFinite(video.duration) || video.duration <= 0) {
        fail('No se pudo determinar la duración para restaurar el progreso.');
        return;
    }

    const target = state.completed
        ? 0
        : Math.min(
            Math.max(0, Number(state.positionSeconds)),
            Math.max(0, video.duration - 0.1)
        );

    if (Math.abs(video.currentTime - target) < 0.05) {
        finish();
        return;
    }

    video.addEventListener('seeked', finish, { once: true });
    video.currentTime = target;
}

function updatePosition(){
    position.textContent = `${formatTime(video.currentTime)} / ${formatTime(video.duration)}`;

    const available = video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0;
    
    backwardButton.disabled = !available;
    forwardButton.disabled = !available;
}

function resetPlayer({ save = true } = {}) {
    let snapshot = null;

    if (save && progressReady && !video.paused) {
        try {
            snapshot = currentSnapshot();
        } catch {
            // El servicio aún puede conservar un guardado pendiente válido.
        }
    }

    const previousSync = progressSync;

    progressSync = null;
    progressReady = false;
    mediaDescriptor = null;

    clearInterval(saveInterval);
    saveInterval = null;

    previousSync?.close({
        snapshot,
        flush: save,
    });

    saveStatus.textContent = 'Guardado inactivo.';
    liveStatus.textContent = 'Mercure desconectado.';

    // A partir de aquí conserva el cuerpo actual de resetPlayer():
    generation += 1;

    descriptorRequest?.abort();
    descriptorRequest = null;

    const previous = hls;
    hls = null;
    previous?.destroy();

    video.pause();
    video.removeAttribute('src');
    video.load();
    video.controls = true;

    audioSelect.replaceChildren(
        new Option('Sin pistas cargadas', '')
    );
    audioSelect.disabled = true;

    subtitleSelect.replaceChildren(
        new Option('Desactivados', '-1')
    );
    subtitleSelect.disabled = true;

    backwardButton.disabled = true;
    forwardButton.disabled = true;
    position.textContent = '00:00 / 00:00';
}

function fail(message){
    // Ante una fuente inválida o un error de autorización,
    // no intentar guardar otro estado desde ese reproductor.
    resetPlayer({ save: false });
    showStatus(message, true);
}

function protectedMediaUrl(value){
    if(typeof value !== 'string' || value.trim() === ''){
        throw new Error('La API no devolvió la URL de reproducción.');
    }

    const url = new URL(value, window.location.origin);

    if(url.origin !== window.location.origin || 
       !url.pathname.startsWith('/api/media/') || 
       url.username !== '' || 
       url.password !== ''
    ){
        throw new Error('La URL de reproducción no está permitida.');
    }

    return url.href;
}

function trackLabel(track, index){
    const name = track.name || `Pista ${index + 1}`;
    const language = track.lang || 'und';
    return `${name} - ${language}`;
}

function refreshTrackSelectors(player){
    if(hls !== player){
        return;
    }

    audioSelect.replaceChildren();

    player.audioTracks.forEach((track, index) => {
        audioSelect.add(
            new Option(trackLabel(track, index), String(index))
        );
    });

    if (player.audioTracks.length === 0) {
        audioSelect.add(new Option('Sin audio', ''));
    } else {
        audioSelect.value = String(player.audioTrack);
    }

    // Con una sola pista se muestra cuál es, pero no hay otra que elegir.
    audioSelect.disabled = player.audioTracks.length < 2;

    subtitleSelect.replaceChildren(
        new Option('Desactivados', '-1')
    );

    player.subtitleTracks.forEach((track, index) => {
        subtitleSelect.add(
            new Option(trackLabel(track, index), String(index))
        );
    });

    subtitleSelect.value = String(
        player.subtitleDisplay ? player.subtitleTrack : -1
    );

    subtitleSelect.disabled = player.subtitleTracks.length === 0;
}

function apiErrorMessage(code) {
    switch (code) {
        case 401:
            return 'El token falta, venció o la sesión dejó de estar activa.';

        case 403:
            return 'Tu cuenta no tiene permiso para reproducir este contenido.';

        case 404:
            return 'El video no está disponible para tu cuenta o su fuente cambió.';

        case 409:
            return 'La fuente necesita completar sus metadatos de reproducción.';

        default:
            return `No se pudo consultar el video. HTTP ${code}.`;
    }
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const videoId = videoIdInput.value.trim();
    const token = tokenInput.value.trim();

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(videoId)) {
        showStatus('Introduce un UUID de video válido.', true);
        return;
    }

    if (token === '' || /\s/.test(token)) {
        showStatus(
            'Pega únicamente el token, sin el prefijo Bearer ni espacios.',
            true
        );
        return;
    }

    if (!Hls.isSupported()) {
        showStatus(
            'Este navegador no admite el modo de reproducción de esta prueba. '
            + 'Utiliza Chrome, Edge o Firefox actualizado.',
            true
        );
        return;
    }

    resetPlayer();

    const currentGeneration = generation;
    const authorization = `Bearer ${token}`;
    const abortController = new AbortController();

    descriptorRequest = abortController;

    // El token queda en la memoria de esta carga.
    tokenInput.value = '';

    showStatus('Consultando el video…');

    try {
        const response = await fetch(
            `/api/media/videos/${encodeURIComponent(videoId)}`,
            {
                headers: {
                    Authorization: authorization,
                    Accept: 'application/json',
                },
                credentials: 'omit',
                cache: 'no-store',
                redirect: 'error',
                signal: abortController.signal,
            }
        );

        if (!response.ok) {
            throw new Error(apiErrorMessage(response.status));
        }

        const payload = await response.json();

        if (currentGeneration !== generation) {
            return;
        }

        descriptorRequest = null;

        mediaDescriptor = payload.data;

        const masterUrl = protectedMediaUrl(
            mediaDescriptor?.masterUrl
        );

        const sync = new PlaybackSync({
            token,
            videoId: videoId.toLowerCase(),

            onState(state) {
                if (progressSync === sync) {
                    showSavedState(state);
                }
            },

            onSaveStatus(message) {
                if (progressSync === sync) {
                    saveStatus.textContent = message;
                }
            },

            onLiveStatus(message) {
                if (progressSync === sync) {
                    liveStatus.textContent = message;
                }
            },

            onFatal(message) {
                if (progressSync === sync) {
                    fail(message);
                }
            },
        });

        progressSync = sync;

        const session = await sync.start();

        if (
            currentGeneration !== generation
            || progressSync !== sync
            || !session
        ) {
            sync.close({ flush: false });
            return;
        }

        if (session.sourcePublicId !== mediaDescriptor.sourcePublicId) {
            throw new Error(
                'La fuente cambió mientras se cargaba el video. Vuelve a cargarlo.'
            );
        }

        video.controls = false;
        progressReady = false;

        const player = new Hls({
            debug: false,

            // Simplifica el prototipo servido mediante importmap.
            enableWorker: false,

            // Nuestro contenido es VOD.
            lowLatencyMode: false,

            xhrSetup(xhr, url) {
                const allowedUrl = protectedMediaUrl(url);

                if (xhr.readyState === XMLHttpRequest.UNSENT) {
                    xhr.open('GET', allowedUrl, true);
                }

                xhr.setRequestHeader(
                    'Authorization',
                    authorization
                );
            },

            // Mantiene la misma política si se utiliza un loader con fetch.
            fetchSetup(context, initParams) {
                const url = protectedMediaUrl(context.url);
                const headers = new Headers(initParams.headers);

                headers.set('Authorization', authorization);

                return new Request(url, {
                    ...initParams,
                    headers,
                    credentials: 'omit',
                    redirect: 'error',
                });
            },
        });

        hls = player;

        player.on(Hls.Events.MEDIA_ATTACHED, () => {
            if (hls === player) {
                player.loadSource(masterUrl);
            }
        });

        player.on(Hls.Events.MANIFEST_PARSED, () => {
            if (
                hls !== player
                || progressSync !== sync
                || sync.closed
            ) {
                return;
            }

            showStatus('Restaurando posición y preferencias guardadas…');

            const restore = () => {
                // Dejar terminar los eventos internos de inicialización de hls.js.
                queueMicrotask(() => {
                    if (
                        hls !== player
                        || progressSync !== sync
                        || sync.closed
                    ) {
                        return;
                    }

                    try {
                        const initialState = sync.state ?? session.state;

                        // Con loadedmetadata ya se ha iniciado la carga del
                        // grupo activo de audio y subtítulos.
                        restorePreferences(
                            player,
                            initialState.preferences
                        );

                        // Habilitar los guardados después de restaurar.
                        enableProgressSaving(
                            player,
                            sync,
                            initialState
                        );
                    } catch (error) {
                        fail(
                            error.message
                            || 'No se pudieron restaurar las preferencias.'
                        );
                    }
                });
            };

            if (video.readyState >= HTMLMediaElement.HAVE_METADATA) {
                restore();
            } else {
                video.addEventListener(
                    'loadedmetadata',
                    restore,
                    { once: true }
                );
            }
        });

        [
            Hls.Events.AUDIO_TRACKS_UPDATED,
            Hls.Events.AUDIO_TRACK_SWITCHED,
            Hls.Events.SUBTITLE_TRACKS_UPDATED,
            Hls.Events.SUBTITLE_TRACK_SWITCH,
        ].forEach((eventName) => {
            player.on(eventName, () => {
                refreshTrackSelectors(player);
            });
        });

        player.on(Hls.Events.ERROR, (_event, data) => {
            if (hls !== player) {
                return;
            }

            const httpStatus = Number(
                data.response?.code
                ?? data.networkDetails?.status
                ?? 0
            );

            if ([401, 403, 404, 409].includes(httpStatus)) {
                fail(apiErrorMessage(httpStatus));
                return;
            }

            if (data.fatal) {
                fail(
                    `La reproducción se detuvo: ${data.details}. `
                    + 'Puedes volver a cargar el video con un token vigente.'
                );
                return;
            }

            showStatus(
                `Incidencia de reproducción: ${data.details}. `
                + 'El reproductor intentará continuar.'
            );
        });

        player.attachMedia(video);
    } catch (error) {
        if (
            error.name === 'AbortError'
            || currentGeneration !== generation
        ) {
            return;
        }

        fail(error.message || 'No se pudo cargar el video.');
    }
});

audioSelect.addEventListener('change', () => {
    if (!hls) {
        return;
    }

    const index = Number(audioSelect.value);

    if (
        Number.isInteger(index)
        && index >= 0
        && index < hls.audioTracks.length
    ) {
        hls.audioTrack = index;
        saveLocalProgress();
    }
});

subtitleSelect.addEventListener('change', () => {
    if (!hls) {
        return;
    }

    const index = Number(subtitleSelect.value);

    if (index === -1) {
        hls.subtitleDisplay = false;
        hls.subtitleTrack = -1;
    } else if (
        Number.isInteger(index)
        && index >= 0
        && index < hls.subtitleTracks.length
    ) {
        hls.subtitleDisplay = true;
        hls.subtitleTrack = index;
    }

    refreshTrackSelectors(hls);
    saveLocalProgress();
});

function seekBy(seconds) {
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
        return;
    }

    video.currentTime = Math.max(
        0,
        Math.min(video.duration, video.currentTime + seconds)
    );
}

backwardButton.addEventListener('click', () => seekBy(-10));
forwardButton.addEventListener('click', () => seekBy(10));

[
    'timeupdate',
    'durationchange',
    'loadedmetadata',
    'emptied',
].forEach((eventName) => {
    video.addEventListener(eventName, updatePosition);
});

video.addEventListener('error', () => {
    if (hls && video.error) {
        fail(`El navegador no pudo reproducir el contenido. Código ${video.error.code}.`);
    }
});

clearButton.addEventListener('click', () => {
    resetPlayer();
    tokenInput.value = '';
    showStatus('Reproductor limpio. Puedes cargar otro video.');
});

window.addEventListener('pagehide', () => {
    resetPlayer();
    tokenInput.value = '';
});

window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        showStatus(
            'La reproducción anterior terminó. Carga nuevamente el video.'
        );
    }
});

video.addEventListener('pause', () => {
    saveLocalProgress();
});

video.addEventListener('seeked', () => {
    saveLocalProgress();
});

video.addEventListener('ended', () => {
    saveLocalProgress();
});

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
        if (!video.paused && !video.ended) {
            saveLocalProgress();
        }

        return;
    }

    // Consultar no mueve el reproductor ni genera un guardado.
    void progressSync?.refresh();
});

window.addEventListener('online', () => {
    void progressSync?.refresh();
    void progressSync?.connectMercure();
});