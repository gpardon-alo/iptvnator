import { traceEpg } from '@iptvnator/shared/logging';
import type { EpgItem } from '@iptvnator/shared/interfaces';

/** Provider failure still permits a backup; rethrow only when no source answers. */
export async function resolveEpgFallback<T>(args: {
    preferUploaded: boolean;
    fetchProvider: () => Promise<T[]>;
    fetchBackup: () => Promise<T[]>;
}): Promise<T[]> {
    if (args.preferUploaded) {
        const backup = await args.fetchBackup();
        if (backup.length) return backup;
        return args.fetchProvider();
    }
    let failure: unknown;
    let failed = false;
    try {
        const provider = await args.fetchProvider();
        if (provider.length) return provider;
    } catch (error) {
        failed = true;
        failure = error;
    }
    const backup = await args.fetchBackup();
    if (backup.length) return backup;
    if (failed) throw failure;
    return [];
}

/** Epoch ms of a portal EPG boundary: unix seconds when present, else the ISO text. */
export function epgBoundaryMs(
    timestamp: string | number | null | undefined,
    iso: string | null | undefined
): number | null {
    const numeric = Number(timestamp);
    if (Number.isFinite(numeric) && numeric > 0) {
        return numeric >= 1e12 ? numeric : numeric * 1000;
    }
    const parsed = Date.parse(iso ?? '');
    return Number.isFinite(parsed) ? parsed : null;
}

const startMs = (item: EpgItem) =>
    epgBoundaryMs(item.start_timestamp, item.start);
const stopMs = (item: EpgItem) =>
    epgBoundaryMs(item.stop_timestamp, item.stop || item.end);

export function airingAt(item: EpgItem, nowMs: number): boolean {
    const start = startMs(item);
    const stop = stopMs(item);
    return start !== null && stop !== null && start <= nowMs && nowMs < stop;
}

/** A current backup takes precedence over a gap, but keep preferred replay and later slots. */
export function fillGuideGap(
    preferred: EpgItem[],
    backup: EpgItem[],
    nowMs: number
): EpgItem[] {
    if (!preferred.length) return backup;
    if (preferred.some((item) => airingAt(item, nowMs))) return preferred;
    const live = backup.find((item) => airingAt(item, nowMs));
    if (!live) return preferred;
    const start = startMs(live) ?? nowMs;
    const stop = stopMs(live) ?? nowMs;
    const history = preferred.filter(
        (item) => (stopMs(item) ?? Infinity) <= start
    );
    const later = preferred.filter((item) => validStartingAt(item, stop));
    const cutoff = later.reduce(
        (time, item) => Math.min(time, startMs(item) ?? Infinity),
        Infinity
    );
    return [
        ...history,
        live,
        ...backup.filter(
            (item) =>
                validStartingAt(item, stop) &&
                (stopMs(item) ?? Infinity) <= cutoff
        ),
        ...later,
    ];
}

function validStartingAt(item: EpgItem, from: number) {
    const start = startMs(item);
    const stop = stopMs(item);
    return start !== null && stop !== null && start >= from && stop > start;
}

export async function lookupUploadedGuide(
    primaryId: string | null | undefined,
    dictionaryId: () => Promise<string | undefined>,
    fetchXmltv: (id: string) => Promise<EpgItem[]>,
    accept: (items: EpgItem[]) => boolean
): Promise<EpgItem[]> {
    const lookup = async (id: string) => {
        const items = await fetchXmltv(id);
        const current = accept(items);
        traceEpg(
            current
                ? 'xmltv_schedule_selected'
                : items.length
                  ? 'xmltv_schedule_incomplete'
                  : 'xmltv_programmes_empty',
            items.length
        );
        return current ? items : [];
    };
    const primary = primaryId?.trim();
    if (primary) {
        const result = await lookup(primary);
        if (result.length) return result;
    }
    const id = await dictionaryId();
    traceEpg(id ? 'dictionary_match' : 'dictionary_stream_not_found');
    return id && id !== primary ? lookup(id) : [];
}

async function timedProvider(fetch: () => Promise<EpgItem[]>) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([
            fetch(),
            new Promise<EpgItem[]>((_, reject) => {
                timer = setTimeout(() => {
                    traceEpg('provider_timeout');
                    reject(new Error('Guide lookup timed out'));
                }, 10000);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

/** Search in preference order, keeping the preferred archive for catch-up. */
export async function resolveGuideFallback(args: {
    nowMs: number;
    preferUploaded: boolean;
    fetchProvider: () => Promise<EpgItem[]>;
    fetchBackup: (accept: (items: EpgItem[]) => boolean) => Promise<EpgItem[]>;
}): Promise<EpgItem[]> {
    let partial: EpgItem[] = [];
    let history: EpgItem[] = [];
    const accept = (items: EpgItem[]) => {
        if (items.some((item) => airingAt(item, args.nowMs))) return true;
        if (!items.length) return false;
        if (items.some((item) => validStartingAt(item, args.nowMs))) {
            if (!partial.length) partial = items;
        } else if (!partial.length && !history.length) history = items;
        return false;
    };
    const result = await resolveEpgFallback({
        preferUploaded: args.preferUploaded,
        fetchProvider: async () => {
            const items = await timedProvider(args.fetchProvider);
            const current = accept(items);
            traceEpg(
                current
                    ? 'provider_schedule_selected'
                    : 'provider_schedule_incomplete',
                items.length
            );
            return current ? items : [];
        },
        fetchBackup: async () => {
            const items = await args.fetchBackup(accept);
            return accept(items) ? items : [];
        },
    }).catch((error) => {
        if (!history.length && !partial.length) throw error;
        return [];
    });
    const preferred = partial.length
        ? [
              ...history.filter(
                  (item) => (stopMs(item) ?? Infinity) <= args.nowMs
              ),
              ...partial.filter(
                  (item) => !history.length || validStartingAt(item, args.nowMs)
              ),
          ]
        : history;
    if (!result.length) return preferred;
    return fillGuideGap(preferred, result, args.nowMs);
}
