import { traceEpg } from '@iptvnator/shared/logging';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EpgSourceSettingsService } from './epg-source-settings.service';
import { inject, Injectable } from '@angular/core';
import { READ_EPG_DICTIONARY } from './dictionary-epg-reader.token';
export { READ_EPG_DICTIONARY } from './dictionary-epg-reader.token';

@Injectable({ providedIn: 'root' })
export class DictionaryEpgService {
    private readonly read = inject(READ_EPG_DICTIONARY);

    private readonly pending = new Map<string, Promise<Map<number, string>>>();
    constructor() {
        inject(EpgSourceSettingsService)
            .changed$.pipe(takeUntilDestroyed())
            .subscribe(() => this.pending.clear());
    }

    idsFor(sourceId: string): Promise<Map<number, string>> {
        const cached = this.pending.get(sourceId);
        if (cached) return cached;
        const lookup = this.load(sourceId).catch(() => {
            if (this.pending.get(sourceId) === lookup)
                this.pending.delete(sourceId);
            traceEpg('dictionary_unavailable');
            return new Map<number, string>();
        });
        this.pending.set(sourceId, lookup);
        return lookup;
    }

    private async load(sourceId: string) {
        const rows = await this.read(sourceId);
        const ids = new Map<number, string>();
        let mismatches = 0;
        for (const row of rows) {
            if (row.provider.source_id !== sourceId) {
                mismatches++;
                continue;
            }
            const id = row.epg?.xmltvId?.trim();
            if (id) ids.set(row.provider.stream_id, id);
        }
        if (mismatches) traceEpg('dictionary_source_mismatch', mismatches);
        traceEpg('dictionary_loaded', ids.size);
        return ids;
    }
}
