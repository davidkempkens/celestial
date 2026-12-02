import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseColor, luminance, lighten, labelColor } from '../../src/render/color.js';
import { LabelLayout, overlaps } from '../../src/render/labels.js';

test('colors are parsed from hex, short hex, rgb and names', () => {
    assert.deepEqual(parseColor('#03588C'), [3, 88, 140]);
    assert.deepEqual(parseColor('#fff'), [255, 255, 255]);
    assert.deepEqual(parseColor('rgb(1, 2, 3)'), [1, 2, 3]);
    assert.deepEqual(parseColor('rgba(10,20,30,.5)'), [10, 20, 30]);
    assert.deepEqual(parseColor('Grey'), [128, 128, 128]);
    assert.equal(parseColor('papayawhip'), null);
});

test('luminance goes from black to white', () => {
    assert.equal(luminance([0, 0, 0]), 0);
    assert.ok(Math.abs(luminance([255, 255, 255]) - 1) < 1e-9);
    assert.ok(luminance([0, 255, 0]) > luminance([0, 0, 255]));
    assert.deepEqual(lighten([0, 100, 255], .5), [128, 178, 255]);
});

test('label colors are light enough to read, and light colors are left alone', () => {
    assert.equal(labelColor('#F2C879'), '#F2C879');
    assert.equal(labelColor('white'), 'white');
    for (const dark of ['#03588C', '#3037BF', '#626973', 'green', '#D9042B']) {
        const readable = labelColor(dark);
        assert.notEqual(readable, dark);
        assert.ok(luminance(parseColor(readable)) >= .2, `${dark} → ${readable}`);
    }
    // Unknown colors pass through
    assert.equal(labelColor('papayawhip'), 'papayawhip');
});

test('labels that would overlap a placed one are left out unless forced', () => {
    const box = (left, top, width = 50, height = 17) => ({ left, top, right: left + width, bottom: top + height });
    assert.ok(overlaps(box(0, 0), box(40, 10)));
    assert.ok(!overlaps(box(0, 0), box(60, 0)));
    assert.ok(overlaps(box(0, 0), box(52, 0), 4));

    const layout = new LabelLayout();
    assert.ok(layout.place(box(0, 0)));
    assert.ok(!layout.place(box(30, 5)));
    assert.ok(layout.place(box(0, 40)));
    assert.ok(layout.place(box(30, 5), true));
    assert.equal(layout.boxes.length, 3);
});
