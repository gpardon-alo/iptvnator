import { EpgSourceSettingsService } from './epg-source-settings.service';
import { TestBed } from '@angular/core/testing';
import {
    DictionaryEpgService,
    READ_EPG_DICTIONARY,
} from './dictionary-epg.service';

describe('DictionaryEpgService', () => {
    const read = jest.fn();
    beforeEach(() => {
        read.mockReset();
        TestBed.configureTestingModule({
            providers: [{ provide: READ_EPG_DICTIONARY, useValue: read }],
        });
    });
    it('uses only the owning source and exact stream ID, trimming XMLTV IDs', async () => {
        read.mockResolvedValue([
            {
                provider: { source_id: 'synthetic-a', stream_id: 7 },
                epg: { xmltvId: ' News.example@SD ' },
            },
            {
                provider: { source_id: 'synthetic-b', stream_id: 8 },
                epg: { xmltvId: 'Other.example' },
            },
            { provider: { source_id: 'synthetic-a', stream_id: 9 } },
            {
                provider: { source_id: 'synthetic-a', stream_id: 10 },
                epg: { xmltvId: null },
            },
            {
                provider: { source_id: 'synthetic-a', stream_id: 11 },
                epg: { xmltvId: '  ' },
            },
        ]);
        expect(
            await TestBed.inject(DictionaryEpgService).idsFor('synthetic-a')
        ).toEqual(new Map([[7, 'News.example@SD']]));
        expect(read).toHaveBeenCalledWith('synthetic-a');
    });
    it('reads fresh dictionaries and tolerates unavailable storage', async () => {
        read.mockRejectedValueOnce(
            new Error('Unavailable')
        ).mockResolvedValueOnce([
            {
                provider: { source_id: 'synthetic-a', stream_id: 7 },
                epg: { xmltvId: 'Fresh.example' },
            },
        ]);
        const service = TestBed.inject(DictionaryEpgService);
        expect(await service.idsFor('synthetic-a')).toEqual(new Map());
        expect(await service.idsFor('synthetic-a')).toEqual(
            new Map([[7, 'Fresh.example']])
        );
    });

    it('shares reads until invalidation and keeps identical stream IDs isolated', async () => {
        const service = TestBed.inject(DictionaryEpgService);
        const row = (source_id: string, xmltvId: string) => ({
            provider: { source_id, stream_id: 7 },
            epg: { xmltvId },
        });
        read.mockResolvedValueOnce([])
            .mockResolvedValueOnce([row('b', 'Second.example')])
            .mockResolvedValueOnce([row('a', 'First.example')]);
        await Promise.all([service.idsFor('a'), service.idsFor('a')]);
        expect(read).toHaveBeenCalledTimes(1);
        expect((await service.idsFor('b')).get(7)).toBe('Second.example');
        TestBed.inject(EpgSourceSettingsService).invalidateLookups();
        expect((await service.idsFor('a')).get(7)).toBe('First.example');
    });
});
