// Physical constants, in SI units
export const G = 6.6743e-11;            // gravitational constant (m³ kg⁻¹ s⁻²)
export const C = 299792458;             // speed of light (m/s)
export const AU = 149597870700;         // astronomical unit (m)
export const LY = 9460730472580800;     // light-year (m)
export const SOLAR_MASS = 1.98847e30;   // kg
export const SOLAR_RADIUS = 6.96342e8;  // m

export const TAU = Math.PI * 2;

export const deg = degrees => degrees * Math.PI / 180;

// View
export const DEFAULT_SCALE = 1e-9;      // px per meter: the inner solar system fills the screen
export const MIN_SCALE = 1e-30;
export const MAX_SCALE = 1e4;
export const ZOOM_STEP = 1 / .9;        // one keyboard or wheel notch
export const HOVER_DISTANCE = 30;       // px beyond a body's edge that still counts as pointing at it
export const FOLLOW_SIZE = 40;          // px: on-screen radius of a body followed from the panels
