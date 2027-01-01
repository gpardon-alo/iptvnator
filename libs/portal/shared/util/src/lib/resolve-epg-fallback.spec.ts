import type { EpgItem } from '@iptvnator/shared/interfaces';
import {
    resolveEpgFallback,
    resolveGuideFallback,
} from './resolve-epg-fallback';

describe('EPG source priority', () => {
    it('stops at the provider when it has programmes', async () => {
        const fetchBackup = jest.fn();
        expect(
            await resolveEpgFallback({
                preferUploaded: false,
                fetchProvider: async () => ['provider'],
                fetchBackup,
            })
        ).toEqual(['provider']);
        expect(fetchBackup).not.toHaveBeenCalled();
    });
    it.each([false, true])(
        'uses backup after provider empty/error (%s)',
        async (fails) => {
            expect(
                await resolveEpgFallback({
                    preferUploaded: false,
                    fetchProvider: async () => {
                        if (fails) throw new Error('Synthetic failure');
                        return [];
                    },
                    fetchBackup: async () => ['backup'],
                })
            ).toEqual(['backup']);
        }
    );
    it('preserves provider errors when neither source answers', async () => {
        await expect(
            resolveEpgFallback({
                preferUploaded: false,
                fetchProvider: async () => {
                    throw new Error('Synthetic failure');
                },
                fetchBackup: async () => [],
            })
        ).rejects.toThrow('Synthetic failure');
    });
    it('honours uploaded-first preference', async () => {
        const fetchProvider = jest.fn();
        expect(
            await resolveEpgFallback({
                preferUploaded: true,
                fetchProvider,
                fetchBackup: async () => ['backup'],
            })
        ).toEqual(['backup']);
        expect(fetchProvider).not.toHaveBeenCalled();
    });
});

describe('full guide freshness', () => {
    const nowMs = Date.parse('2026-12-31T12:00:00Z');
    const history = { stop: '2026-11-28T11:00:00Z' } as EpgItem;
    const ended = { stop: '2026-12-31T12:00:00Z' } as EpgItem;
    const live = {
        start: '2026-12-31T11:30:00Z',
        stop: '2026-12-31T12:30:00Z',
    } as EpgItem;

    it('keeps non-overlapping replay history when uploaded-first data expires', async () => {
        expect(
            await resolveGuideFallback({
                nowMs,
                preferUploaded: true,
                fetchBackup: async () => [history, ended],
                fetchProvider: async () => [live],
            })
        ).toEqual([history, live]);
    });

    it('retains the archive when no newer guide exists', async () => {
        expect(
            await resolveGuideFallback({
                nowMs,
                preferUploaded: false,
                fetchProvider: async () => [history],
                fetchBackup: async () => [],
            })
        ).toEqual([history]);
    });

    it('retains upcoming programmes if the backup is empty', async () => {
        const upcoming = {
            start_timestamp: String(nowMs / 1000 + 60),
            stop_timestamp: String(nowMs / 1000 + 120),
        } as EpgItem;
        const fetchBackup = jest.fn().mockResolvedValue([]);
        expect(
            await resolveGuideFallback({
                nowMs,
                preferUploaded: false,
                fetchProvider: async () => [history, upcoming],
                fetchBackup,
            })
        ).toEqual([history, upcoming]);
        expect(fetchBackup).toHaveBeenCalled();
    });

    it.each([false, true])(
        'fills a gap across UTC offsets (uploaded first %s)',
        async (preferUploaded) => {
            const future = {
                start: '2026-12-31T14:30:00+02:00',
                stop: '2026-12-31T15:30:00+02:00',
            } as EpgItem;
            const partial = [history, future];
            const result = await resolveGuideFallback({
                nowMs,
                preferUploaded,
                fetchProvider: async () => (preferUploaded ? [live] : partial),
                fetchBackup: async () => (preferUploaded ? partial : [live]),
            });
            expect(result).toEqual([history, live, future]);
        }
    );

    it('skips invalid times and accepts millisecond boundaries at start', async () => {
        const current = {
            start_timestamp: String(nowMs),
            stop_timestamp: String(nowMs + 1000),
        } as EpgItem;
        expect(
            await resolveGuideFallback({
                nowMs,
                preferUploaded: false,
                fetchProvider: async () => [
                    { start: 'bad', stop: 'bad' } as EpgItem,
                ],
                fetchBackup: async () => [current],
            })
        ).toEqual([current]);
    });
    it('allows the backup to answer after a provider timeout', async () => {
        jest.useFakeTimers();
        try {
            const result = resolveGuideFallback({
                nowMs,
                preferUploaded: false,
                fetchProvider: () => new Promise(() => undefined),
                fetchBackup: async () => [live],
            });
            await jest.advanceTimersByTimeAsync(10000);
            expect(await result).toEqual([live]);
        } finally {
            jest.useRealTimers();
        }
    });
});
