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
    const seconds = Number(timestamp);
    if (Number.isFinite(seconds) && seconds > 0) {
        return seconds * 1000;
    }
    const parsed = Date.parse(iso ?? '');
    return Number.isFinite(parsed) ? parsed : null;
}

/** Search in preference order, keeping the preferred archive for catch-up. */
export async function resolveGuideFallback(args: {
    nowMs: number;
    preferUploaded: boolean;
    fetchProvider: () => Promise<EpgItem[]>;
    fetchBackup: (accept: (items: EpgItem[]) => boolean) => Promise<EpgItem[]>;
}): Promise<EpgItem[]> {
    let history: EpgItem[] = [];
    const stopMs = (item: EpgItem) =>
        epgBoundaryMs(item.stop_timestamp, item.stop || item.end) ?? Infinity;
    const unexpired = (item: EpgItem) => stopMs(item) > args.nowMs;
    const accept = (items: EpgItem[]) => {
        if (!items.length) return false;
        // Some providers omit times. Only skip a known expired schedule.
        if (items.some(unexpired)) return true;
        if (!history.length) history = items;
        return false;
    };

    const result = await resolveEpgFallback({
        preferUploaded: args.preferUploaded,
        fetchProvider: async () => {
            const items = await args.fetchProvider();
            return accept(items) ? items : [];
        },
        fetchBackup: async () => {
            const items = await args.fetchBackup(accept);
            return accept(items) ? items : [];
        },
    }).catch((error) => {
        if (!history.length) throw error;
        return [];
    });
    if (!result.length) return history;
    if (!history.length) return result;

    // Prefer the original source for replay, without overlapping the live slot.
    const fresh = result.filter(unexpired);
    const cutoff = fresh.reduce(
        (time, item) =>
            Math.min(
                time,
                epgBoundaryMs(item.start_timestamp, item.start) ?? time
            ),
        args.nowMs
    );
    return [...history.filter((item) => stopMs(item) <= cutoff), ...fresh];
}
