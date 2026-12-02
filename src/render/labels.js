// Keeps labels from covering each other. Labels are placed most important first, and one that
// would overlap a label already placed is left out, unless it is forced.

const PADDING = 4;   // px kept free between labels

export function overlaps(a, b, padding = 0) {
    return a.left < b.right + padding && b.left < a.right + padding
        && a.top < b.bottom + padding && b.top < a.bottom + padding;
}

export class LabelLayout {
    boxes = [];

    fits(box) {
        return this.boxes.every(other => !overlaps(box, other, PADDING));
    }

    // Place the box if it is free, or anyway if `force`. Returns whether it was placed.
    place(box, force = false) {
        if (!force && !this.fits(box)) return false;
        this.boxes.push(box);
        return true;
    }
}
