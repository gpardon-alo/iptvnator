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

    it('stops at a provider with upcoming programmes', async () => {
        const upcoming = {
            start_timestamp: String(nowMs / 1000 + 60),
            stop_timestamp: String(nowMs / 1000 + 120),
        } as EpgItem;
        const fetchBackup = jest.fn();
        expect(
            await resolveGuideFallback({
                nowMs,
                preferUploaded: false,
                fetchProvider: async () => [history, upcoming],
                fetchBackup,
            })
        ).toEqual([history, upcoming]);
        expect(fetchBackup).not.toHaveBeenCalled();
    });
});
