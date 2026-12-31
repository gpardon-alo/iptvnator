import { DiscoveryStreamSelection } from './discovery-stream-selection';

describe('Discovery stream failover', () => {
    const sources = [{ id: '4k' }, { id: 'hd' }, { id: 'sd' }];

    it('tries each ranked option once and leaves the last failure visible', () => {
        const stream = new DiscoveryStreamSelection();
        stream.select('4k');
        stream.advance('4k', sources);
        expect(stream.id()).toBe('hd');
        stream.advance('4k', sources);
        expect(stream.id()).toBe('hd');
        stream.advance('hd', sources);
        expect(stream.id()).toBe('sd');
        stream.advance('sd', sources);
        stream.advance('sd', sources);
        expect(stream.id()).toBe('sd');
    });

    it('starts a new pass with a manual choice and respects filtered options', () => {
        const stream = new DiscoveryStreamSelection();
        stream.select('4k');
        stream.advance('4k', sources);
        stream.select('sd');
        stream.advance('sd', sources);
        expect(stream.id()).toBe('4k');
        stream.select('sd');
        stream.advance('sd', sources.slice(1));
        expect(stream.id()).toBe('hd');
        stream.advance('hd', sources.slice(1));
        expect(stream.id()).toBe('hd');
    });
});
