import { Injector } from '@angular/core';
import { DictionaryEpgService } from '@iptvnator/services/dictionary-epg';
import {
    resolveGuideFallback,
    lookupUploadedGuide,
} from '@iptvnator/portal/shared/util/epg';
import type { EpgItem } from '@iptvnator/shared/interfaces';

/** Load the EPG identity waterfall on demand, keeping it off the startup path. */
export function resolveXtreamEpg(
    injector: Injector,
    args: {
        epgChannelId: string | null | undefined;
        playlistId?: string;
        streamId?: number;
        preferUploaded: boolean;
        fetchProvider: () => Promise<EpgItem[]>;
    },
    fetchXmltv: (id: string) => Promise<EpgItem[]>,
    nowMs = Date.now()
): Promise<EpgItem[]> {
    return resolveGuideFallback({
        ...args,
        nowMs,
        fetchBackup: (accept) =>
            lookupUploadedGuide(
                args.epgChannelId,
                async () => {
                    if (!args.playlistId || args.streamId == null)
                        return undefined;
                    return (
                        await injector
                            .get(DictionaryEpgService)
                            .idsFor(args.playlistId)
                    ).get(Number(args.streamId));
                },
                fetchXmltv,
                accept
            ),
    });
}
