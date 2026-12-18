import { it } from 'node:test';
import assert from 'node:assert/strict';
import { quoteViewportFrame } from '../components/useQuoteViewport';

it('aligns the drawer once when the browser has already shifted its fixed layer', () => {
  for (const nativeShift of [0, 80, -20]) for (const visibleTop of [0, 80, 150]) for (const oldTop of [0, 80]) {
    const measuredTop = nativeShift + oldTop;
    const frame = quoteViewportFrame({ height: 320, offsetTop: visibleTop }, 844, oldTop, measuredTop);
    assert.equal(nativeShift + frame.top, visibleTop);
    assert.equal(frame.height, 320);
    const next = quoteViewportFrame({ height: 320, offsetTop: visibleTop }, 844, frame.top, nativeShift + frame.top);
    assert.deepEqual(next, frame, 'Repeated viewport events must not accumulate offsets');
  }
});
it('restores full height and handles a temporarily empty or absent visual viewport', () => {
  assert.deepEqual(quoteViewportFrame({ height: 844, offsetTop: 0 }, 844, 80, 80), { height: 844, top: 0 });
  assert.deepEqual(quoteViewportFrame(null, 667, 0, 0), { height: 667, top: 0 });
  assert.deepEqual(quoteViewportFrame({ height: 0, offsetTop: -12 }, 667, 0, 0), { height: 667, top: 0 });
});
