export class PlaybackSync {
    constructor({
        token,
        videoId,
        onState,
        onSaveStatus,
        onLiveStatus,
        onFatal,
    }) {
        this.token = token;
        this.videoId = videoId;

        this.onState = onState;
        this.onSaveStatus = onSaveStatus;
        this.onLiveStatus = onLiveStatus;
        this.onFatal = onFatal;

        this.sessionId = null;
        this.sourceId = null;
        this.sequence = 0;

        this.states = new Map();

        this.pending = null;
        this.flight = null;
        this.saving = false;
        this.saveFailures = 0;
        this.saveTimer = null;

        this.events = null;
        this.connecting = false;
        this.liveFailures = 0;
        this.liveTimer = null;

        this.requests = new Set();
        this.closed = false;
    }

    get state() {
        return this.states.get(this.videoId) ?? null;
    }

    async start() {
        const result = await this.request(
            '/api/me/playback-sessions',
            {
                method: 'POST',
                body: {
                    videoPublicId: this.videoId,
                    deviceId: this.deviceId(),
                },
            }
        );

        if (this.closed) {
            return null;
        }

        this.sessionId = result.sessionPublicId;
        this.sourceId = result.sourcePublicId;

        const sequence = Number(result.lastSequence);

        if (!Number.isSafeInteger(sequence) || sequence < 0) {
            throw new Error('La API devolvió una secuencia inválida.');
        }

        this.sequence = sequence;
        this.acceptState(result.state);

        this.onSaveStatus('Sesión creada. Progreso recuperado.');

        // Una caída de Mercure no impide guardar mediante la API.
        void this.connectMercure();

        return result;
    }

    deviceId() {
        const key = 'streamapp.playback.device';

        try {
            let value = localStorage.getItem(key);

            if (!value || !/^[a-zA-Z0-9._:-]{1,128}$/.test(value)) {
                value = `browser-${crypto.randomUUID()}`;
                localStorage.setItem(key, value);
            }

            return value;
        } catch {
            return `browser-${crypto.randomUUID()}`;
        }
    }

    async request(path, {
        method = 'GET',
        body,
        keepalive = false,
    } = {}) {
        const controller = new AbortController();

        const record = {
            controller,
            timer: setTimeout(() => controller.abort(), 20_000),
        };

        this.requests.add(record);

        try {
            const headers = {
                Authorization: `Bearer ${this.token}`,
                Accept: 'application/json',
            };

            if (body !== undefined) {
                headers['Content-Type'] = 'application/json';
            }

            const response = await fetch(path, {
                method,
                headers,
                body: body === undefined
                    ? undefined
                    : JSON.stringify(body),

                // Necesario para aceptar la cookie privada de Mercure.
                credentials: 'same-origin',

                cache: 'no-store',
                redirect: 'error',
                signal: controller.signal,
                keepalive,
            });

            const payload = await response.json().catch(() => null);

            if (!response.ok) {
                const error = new Error(
                    payload?.message || `Error HTTP ${response.status}.`
                );

                error.status = response.status;
                throw error;
            }

            if (!payload || !Object.hasOwn(payload, 'data')) {
                throw new Error('La API devolvió una respuesta inválida.');
            }

            return payload.data;
        } finally {
            clearTimeout(record.timer);
            this.requests.delete(record);
        }
    }

    acceptState(state) {
        if (
            this.closed
            || !state
            || state.videoPublicId !== this.videoId
            || typeof state.revision !== 'string'
            || !/^\d+$/.test(state.revision)
        ) {
            return;
        }

        const previous = this.states.get(state.videoPublicId);

        // Primero descartar eventos antiguos o duplicados.
        if (
            previous
            && BigInt(state.revision) <= BigInt(previous.revision)
        ) {
            return;
        }

        // Un estado más reciente sí puede indicar un cambio de fuente.
        if (state.sourcePublicId !== this.sourceId) {
            this.fatal(
                'La fuente del video cambió. Vuelve a cargarlo.'
            );
            return;
        }

        this.states.set(state.videoPublicId, state);
        this.onState(state);
    }

    queue(snapshot) {
        if (this.closed || !this.sessionId || !snapshot) {
            return;
        }

        // Durante una petición conservamos solamente el estado local más reciente.
        this.pending = { ...snapshot };

        void this.flush();
    }

    nextPayload(snapshot, endSession = false) {
        if (this.sequence >= Number.MAX_SAFE_INTEGER) {
            throw new Error('Se agotó la secuencia de la sesión.');
        }

        this.sequence += 1;

        return {
            ...snapshot,
            sourcePublicId: this.sourceId,
            sequence: this.sequence,
            endSession,
        };
    }

    async flush() {
        if (
            this.closed
            || this.saving
            || this.saveTimer !== null
        ) {
            return;
        }

        this.saving = true;

        try {
            while (!this.closed && (this.flight || this.pending)) {
                if (!this.flight) {
                    const snapshot = this.pending;
                    this.pending = null;

                    this.flight = {
                        snapshot,
                        payload: this.nextPayload(snapshot),
                    };
                }

                // Si hubo un error, flight conserva exactamente el mismo payload.
                const current = this.flight;

                this.onSaveStatus(
                    `Guardando secuencia ${current.payload.sequence}…`
                );

                const result = await this.request(
                    `/api/me/playback-sessions/${this.sessionId}/progress`,
                    {
                        method: 'PUT',
                        body: current.payload,
                        keepalive: true,
                    }
                );

                if (this.closed) {
                    return;
                }

                const lastSequence = Number(result.lastSequence);

                if (
                    !Number.isSafeInteger(lastSequence)
                    || lastSequence < current.payload.sequence
                ) {
                    throw new Error('La API devolvió una secuencia inválida.');
                }

                this.sequence = Math.max(this.sequence, lastSequence);
                this.flight = null;
                this.saveFailures = 0;

                this.acceptState(result.state);

                if (this.closed) {
                    return;
                }

                if (result.sessionEnded) {
                    this.fatal(
                        'Esta sesión de reproducción ya terminó. Vuelve a cargar el video.'
                    );
                    return;
                }

                this.onSaveStatus(
                    result.applied
                        ? `Guardado confirmado. Revisión ${result.state.revision}.`
                        : 'Reenvío reconocido; no se duplicó el guardado.'
                );
            }
        } catch (error) {
            if (this.closed) {
                return;
            }

            if (this.isPermanent(error)) {
                this.fatal(error.message);
                return;
            }

            const delay = Math.min(
                30_000,
                1_000 * (2 ** Math.min(this.saveFailures++, 5))
            );

            this.onSaveStatus(
                'No se confirmó el guardado. Se reintentará con la misma secuencia.'
            );

            this.saveTimer = setTimeout(() => {
                this.saveTimer = null;
                void this.flush();
            }, delay);
        } finally {
            this.saving = false;
        }
    }

    isPermanent(error) {
        return (
            Number.isInteger(error.status)
            && error.status >= 400
            && error.status < 500
            && ![408, 429].includes(error.status)
        );
    }

    async refresh() {
        if (this.closed) {
            return;
        }

        try {
            const state = await this.request(
                `/api/me/videos/${this.videoId}/progress`
            );

            this.acceptState(state);
        } catch (error) {
            if (this.closed) {
                return;
            }

            if (this.isPermanent(error)) {
                this.fatal(error.message);
            } else {
                this.onLiveStatus(
                    'No se pudo consultar el progreso actual. Se reintentará.'
                );

                this.scheduleMercure(5_000);
            }
        }
    }

    scheduleMercure(delay) {
        if (this.closed) {
            return;
        }

        clearTimeout(this.liveTimer);

        this.liveTimer = setTimeout(() => {
            this.liveTimer = null;
            void this.connectMercure();
        }, delay);
    }

    async connectMercure() {
        if (this.closed || this.connecting) {
            return;
        }

        this.connecting = true;
        clearTimeout(this.liveTimer);
        this.liveTimer = null;

        try {
            this.onLiveStatus('Autorizando suscripción privada…');

            const subscription = await this.request(
                '/api/me/playback-subscription',
                {
                    method: 'POST',
                    body: {},
                }
            );

            if (this.closed) {
                return;
            }

            const url = new URL(
                subscription.hubUrl,
                window.location.origin
            );

            if (
                url.origin !== window.location.origin
                || url.pathname !== '/.well-known/mercure'
                || url.username !== ''
                || url.password !== ''
                || typeof subscription.topic !== 'string'
            ) {
                throw new Error('La API devolvió una suscripción inválida.');
            }

            url.searchParams.set('topic', subscription.topic);

            this.events?.close();

            const events = new EventSource(url, {
                withCredentials: true,
            });

            this.events = events;

            events.onopen = () => {
                if (this.closed || this.events !== events) {
                    return;
                }

                this.liveFailures = 0;
                this.onLiveStatus('Mercure conectado.');

                // Cubre eventos perdidos, también en la primera conexión.
                void this.refresh();
            };

            events.onmessage = (event) => {
                if (this.closed || this.events !== events) {
                    return;
                }

                try {
                    const message = JSON.parse(event.data);

                    if (message.eventType === 'playback.progress_updated') {
                        this.acceptState(message.data?.state);
                    }
                } catch {
                    // Un evento inválido no debe romper el reproductor.
                }
            };

            events.onerror = () => {
                if (this.closed || this.events !== events) {
                    return;
                }

                events.close();
                this.events = null;

                const delay = Math.min(
                    30_000,
                    1_000 * (2 ** Math.min(this.liveFailures++, 5))
                );

                this.onLiveStatus(
                    'Mercure desconectado. Se renovará la autorización y se reconectará.'
                );

                this.scheduleMercure(delay);
            };

            const expiresIn =
                Date.parse(subscription.expiresAt) - Date.now();

            const suggested =
                Number(subscription.renewAfterSeconds) * 1_000;

            const renewal = Number.isFinite(expiresIn)
                && Number.isFinite(suggested)
                ? Math.max(1_000, Math.min(suggested, expiresIn - 30_000))
                : 60_000;

            this.scheduleMercure(renewal);
        } catch (error) {
            if (this.closed) {
                return;
            }

            if (this.isPermanent(error)) {
                this.fatal(error.message);
                return;
            }

            this.onLiveStatus(
                'No se pudo renovar Mercure. El guardado por API sigue disponible.'
            );

            this.scheduleMercure(5_000);
        } finally {
            this.connecting = false;
        }
    }

    fatal(message) {
        if (this.closed) {
            return;
        }

        this.close({ flush: false });
        this.onFatal(message);
    }

    close({ snapshot = null, flush = true } = {}) {
        if (this.closed) {
            return;
        }

        // No reenviar un estado ya confirmado de un reproductor pausado.
        // Podría haber un progreso posterior de otro dispositivo.
        const unsaved = snapshot
            ?? this.pending
            ?? this.flight?.snapshot
            ?? null;

        let finalPayload = null;

        if (flush && unsaved && this.sessionId) {
            finalPayload = this.nextPayload(unsaved, true);
        }

        const token = this.token;
        const sessionId = this.sessionId;

        this.closed = true;

        clearTimeout(this.saveTimer);
        clearTimeout(this.liveTimer);

        this.events?.close();
        this.events = null;

        for (const request of this.requests) {
            clearTimeout(request.timer);
            request.controller.abort();
        }

        this.requests.clear();
        this.pending = null;
        this.flight = null;
        this.token = '';

        if (finalPayload) {
            // La secuencia superior protege frente a una petición previa
            // que pudo llegar al servidor aunque se haya abortado localmente.
            void fetch(
                `/api/me/playback-sessions/${sessionId}/progress`,
                {
                    method: 'PUT',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                    credentials: 'same-origin',
                    redirect: 'error',
                    keepalive: true,
                    body: JSON.stringify(finalPayload),
                }
            ).catch(() => {
                // El guardado al salir es un último intento.
                // Los guardados periódicos son la protección principal.
            });
        }
    }
}