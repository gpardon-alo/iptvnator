import { signal } from '@angular/core';

/** One pass through the filtered, quality-ranked sources of a Discovery card. */
export class DiscoveryStreamSelection {
    private readonly failed = new Set<string>();
    readonly id = signal('');

    select(id: string): void {
        this.failed.clear();
        this.id.set(id);
    }

    advance(failedId: string, sources: readonly { id: string }[]): void {
        if (failedId !== this.id() || this.failed.has(failedId)) return;
        this.failed.add(failedId);
        const next = sources.find((source) => !this.failed.has(source.id));
        // Keep the last player's diagnostic and recovery controls on exhaustion.
        if (next) this.id.set(next.id);
    }
}
