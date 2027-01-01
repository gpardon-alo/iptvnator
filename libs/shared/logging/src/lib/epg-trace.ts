import { redactSensitiveData } from './redact-sensitive-data';

/** Renderer opt-in. Never accept a URL, title, provider response or error object. */
export function traceEpg(
    reason:
        | 'dictionary_unavailable'
        | 'dictionary_source_mismatch'
        | 'dictionary_loaded'
        | 'dictionary_stream_not_found'
        | 'dictionary_match'
        | 'provider_schedule_selected'
        | 'provider_schedule_incomplete'
        | 'xmltv_programmes_empty'
        | 'xmltv_schedule_selected'
        | 'xmltv_schedule_incomplete'
        | 'provider_timeout'
        | 'cached_empty_result',
    count = 0
): void {
    if (
        (globalThis as typeof globalThis & { IPTVNATOR_TRACE_EPG?: boolean })
            .IPTVNATOR_TRACE_EPG === true
    ) {
        console.debug('[EPG]', redactSensitiveData({ reason, count }));
    }
}
