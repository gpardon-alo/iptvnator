import { Injector } from '@angular/core';
import { DictionaryEpgService } from '@iptvnator/services/dictionary-epg';
import type { EpgItem } from '@iptvnator/shared/interfaces';
import { resolveXtreamEpg } from './xtream-dictionary-epg.lookup';

describe('Xtream dictionary EPG lookup', () => {
    it('continues past expired provider and primary XMLTV schedules', async () => {
        const now = Math.floor(Date.now() / 1000);
        const programme = (start: number, stop: number) =>
            ({
                start_timestamp: String(now + start),
                stop_timestamp: String(now + stop),
            }) as EpgItem;
        const history = programme(-3000, -2000);
        const live = programme(-60, 60);
        const injector = Injector.create({
            providers: [
                {
                    provide: DictionaryEpgService,
                    useValue: {
                        idsFor: async () => new Map([[7, 'dictionary']]),
                    },
                },
            ],
        });
        const result = await resolveXtreamEpg(
            injector,
            {
                playlistId: 'synthetic',
                streamId: 7,
                epgChannelId: 'primary',
                preferUploaded: false,
                fetchProvider: async () => [history],
            },
            async (id) => (id === 'primary' ? [programme(-500, 0)] : [live])
        );
        expect(result).toEqual([history, live]);
    });

    it.each([0, 7, undefined])(
        'distinguishes a missing stream ID from %s',
        async (streamId) => {
            const programmes = [{ title: 'Synthetic bulletin' } as EpgItem];
            const idsFor = jest
                .fn()
                .mockResolvedValue(new Map([[streamId, 'News.example@SD']]));
            const injector = Injector.create({
                providers: [
                    { provide: DictionaryEpgService, useValue: { idsFor } },
                ],
            });
            const fetchXmltv = jest.fn().mockResolvedValue(programmes);
            const result = await resolveXtreamEpg(
                injector,
                {
                    playlistId: 'synthetic',
                    streamId,
                    epgChannelId: undefined,
                    preferUploaded: false,
                    fetchProvider: async () => [],
                },
                fetchXmltv
            );
            if (streamId === undefined) {
                expect(result).toEqual([]);
                expect(idsFor).not.toHaveBeenCalled();
                expect(fetchXmltv).not.toHaveBeenCalled();
            } else {
                expect(result).toEqual(programmes);
                expect(idsFor).toHaveBeenCalledWith('synthetic');
                expect(fetchXmltv).toHaveBeenCalledWith('News.example@SD');
            }
        }
    );

    it.each([false, true])(
        'shares a dictionary schedule across variants with missing and incorrect IDs (%s)',
        async (preferUploaded) => {
            const nowMs = Date.parse('2026-01-01T12:00:00Z');
            const current = {
                start: '2026-01-01T12:00:00Z',
                stop: '2026-01-01T13:00:00Z',
            } as EpgItem;
            const idsFor = async () =>
                new Map([
                    [41, 'Shared.example@East'],
                    [42, 'Shared.example@East'],
                ]);
            const injector = Injector.create({
                providers: [
                    { provide: DictionaryEpgService, useValue: { idsFor } },
                ],
            });
            const provider = jest.fn().mockResolvedValue([]);
            for (const streamId of [41, 42]) {
                const items = await resolveXtreamEpg(
                    injector,
                    {
                        playlistId: 'a',
                        streamId,
                        epgChannelId: streamId === 41 ? null : 'wrong.example',
                        preferUploaded,
                        fetchProvider: provider,
                    },
                    async (id) =>
                        id === 'Shared.example@East' ? [current] : [],
                    nowMs
                );
                expect(items).toEqual([current]);
            }
            expect(provider).toHaveBeenCalledTimes(preferUploaded ? 0 : 2);
        }
    );
});
