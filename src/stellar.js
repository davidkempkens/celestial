// How a star lives and dies: mass, radius, luminosity, temperature, core and type as functions of
// its starting mass, metallicity and age. A port of SSE, the single star evolution formulae of
// J. R. Hurley, O. R. Pols & C. A. Tout, 2000, MNRAS 315, 543 ("Comprehensive analytic formulae for
// stellar evolution as a function of mass and metallicity"), with its default options: Reimers winds
// with η = 0.5, modified-Mestel white dwarf cooling, neutron star and black hole masses after
// Belczynski et al. (2002) and neutron stars up to 3 M☉. Valid from 0.1 to 100 M☉ and Z = 0.0001 to
// 0.03. Units as in SSE: solar masses, radii and luminosities, and Myr.
//
// The Fortran arrays start at 1, and so do these, so every index matches the original.
// Spin, the convective envelope and the supernova kick of SSE are left out; the kick is up to the
// caller.

// Coefficients of the fits (zdata.h)
const XZ = [0, 0.3970417, -0.32913574, 0.34776688, 0.37470851, 0.09011915, 8.527626, -24.41225973, 56.43597107, 37.06152575, 5.4562406, 0.00025546, -0.00123461, -0.00023246, 0.00045519, 0.00016176, 5.432889, -8.62157806, 13.44202049, 14.51584135, 3.39793084, 5.563579, -10.32345224, 19.4432298, 18.97361347, 4.16903097, 0.7886606, -2.90870942, 6.54713531, 4.05606657, 0.53287322, 0.00586685, -0.01704237, 0.03872348, 0.02570041, 0.00383376, 1.715359, 0.62246212, -0.92557761, -1.16996966, -0.30631491, 6.597788, -0.42450044, -12.13339427, -10.73509484, -2.51487077, 10.08855, -7.11727086, -31.67119479, -24.24848322, -5.33608972, 1.012495, 0.3269969, -0.00923418, -0.03876858, -0.0041275, 0.07490166, 0.02410413, 0.07233664, 0.03040467, 0.00197741, 0.01077422, 3.082234, 0.9447205, -2.15200882, -2.49219496, -0.63848738, 17.84778, -7.4534569, -48.96066856, -40.05386135, -9.09331816, 0.00022582, -0.00186899, 0.00388783, 0.00142402, -0.00007671]
const XT = [0, 1593.89, 2053.038, 1231.226, 232.7785, 2706.708, 1483.131, 577.2723, 74.1123, 146.6143, -104.8442, -67.95374, -13.91127, 0.0414196, 0.04564888, 0.02958542, 0.005571483, 0.3426349, 19.49814, 1.758178, -6.008212, -4.470533, 4.90383, 0.05212154, 0.03166411, -0.002750074, -0.002271549, 1.312179, -0.3294936, 0.0923186, 0.02610989, 0.8073972]
const XL = [0, 1.031538, -0.243448, 7.732821, 6.460705, 1.374484, 1.043715, -1.577474, -5.168234, -5.596506, -1.299394, 785.9573, -8.542048, -26.42511, -9.585707, 3858.911, 2459.681, -76.30093, -348.6057, -48.61703, 288.872, 295.2979, 185.0341, 37.97254, 7.19658, 0.5613746, 0.3805871, 0.08398728, 0.23214, 0.001828075, -0.02232007, -0.003378734, 0.01163659, 0.003427682, 0.001421393, -0.003710666, 0.0104802, -0.01231921, -0.0168686, -0.004234354, 1.55559, -0.3223927, -0.5197429, -0.1066441, 0.3855707, -0.6104166, 5.676742, 10.60894, 5.284014, 0.3579064, -0.6442936, 5.494644, 10.54952, 5.280991, 0.9587587, 0.8777464, 0.2017321, 0.1910302, 0.1158624, 0.0334899, 0.002599706, 0.3931056, 0.07277637, -0.1366593, -0.04508946, 0.3267776, 0.1204424, 0.09988332, 0.02455361, 0.5990212, 0.05570264, 0.06207626, 0.01777283]
const XR = [0, 0.2187715, -2.154437, -3.768678, -1.975518, -0.3021475, 1.46644, 1.839725, 6.442199, 4.023635, 0.6957529, 26.52091, 81.78458, 115.6058, 76.33811, 19.50698, 1.472103, -2.947609, -3.312828, -0.9945065, 3.071048, -5.679941, -9.745523, -3.594543, -0.08672073, 2.61789, 1.019135, -0.03292551, -0.07445123, 0.01075567, 0.01773287, 0.009610479, 0.001732469, 1.476246, 1.899331, 1.19501, 0.3035051, 5.502535, -0.06601663, 0.09968707, 0.03599801, 0.4907546, -0.1683928, -0.3108742, -0.07202918, 4.53707, -4.465455, -1.61269, -1.623246, 1.79622, 0.281402, 1.423325, 0.3421036, 2.256216, 0.37734, 1.537867, 0.4396373, 0.001564231, 0.001653042, -0.004439786, -0.004951011, -0.00121653, 5.210157, -4.143695, -2.12087, 1.071489, -0.1164852, -0.08623831, -0.01582349, 0.7108492, 0.7935927, 0.3926983, 0.03622146, 3.478514, -0.02585474, -0.01512955, -0.002833691, 0.003969331, 0.004539076, 0.001720906, 0.0001897857, 0.9132108, -0.1653695, 0.03636784, 0.01192334, 0.01083057, 1.230969, 1.551656, -0.1668868, 0.5818123, -11.05027, -16.6807, 0.7615495, 0.1068243, -0.2011333, -0.09371415, -0.1015564, -0.2161264, -0.05182516, -0.3868776, -0.5457078, -0.1463472, 9.409838, 1.522928, 0.7330122, 0.5192827, 0.2316416, 0.008346941, 1.172768, -0.1209262, -0.1193023, -0.02859837, 0.3982622, -0.2296279, -0.2262539, -0.05219837, 3.571038, -0.02223625, -0.02611794, -0.006359648]
const XG = [0, 95.11033, 68.19618, -10.45625, -14.74939, 31.13458, 10.12033, -4.650511, -2.463185, 1.413057, 0.4578814, -0.06850581, -0.05588658, 39.10862, 51.96646, 22.6497, 2.87368, 4.597479, -0.2855179, 0.2709724, 6.682518, 0.2827718, -0.07294429, 4.637345, 9.301992, 162.6062, -11.68838, -5.498343, 0.3336833, -0.1458043, -0.02011751, 74.25137, 17.90236, 30.3391, 10.18259, 926.8325, -97.39859, -77.02152, -31.58268, 11.27018, 1.622158, -1.443664, -0.9474699, 2.474401, 0.3892972, 0.9960283, 0.8164393, 2.38383, 2.223436, 0.8638115, 0.1231572, 0.2561062, 0.07072646, -0.05444596, -0.05798167, -0.01349129, 1.157338, 1.467883, 4.299661, 3.1305, 0.699208, 0.01640687, 0.4022765, 0.305001, 0.9962137, 0.7914079, 0.1728098, 1.125124, 1.306486, 3.622359, 2.601976, 0.303127, -0.1343798, 0.3349489, 0.004531269, 0.1131793, 0.2300156, 0.07632745, 1.467794, 2.798142, 9.45558, 8.963904, 3.339719, 0.4426929, 0.4658512, 0.2597451, 0.9048179, 0.7394505, 0.1607092, 1.110866, 0.9623856, 2.735487, 2.445602, 0.8826352, 0.1140142, -0.1584333, -0.1728865, -0.4461431, -0.3925259, -0.1276203, -0.01308728, 0.09796164, 1.350554, 0.1445216, -0.06180219, 0.03093878, 0.0156709, 1.304129, 0.1395919, 0.004142455, -0.009732503, 0.5114149, -0.0116085]
const XH = [0, 2751.631, 355.7098, -0.03820831, 0.05872664, 15, 107.1738, -89.70339, -39.49739, 734.8793, -153.102, -37.937, 9.219293, -2.005865, -0.5561309, 2.917412, 1.57529, 0.5751814, 0.637176, 0.3880523, 4.916389, 2.862149, 0.784485, 3.629118, -0.9112722, 1.042291, 16.09901, 7.391573, 22.7701, 8.334227, 0.17475, 0.06271202, -0.02324229, -0.01844559, 2.752869, 0.02729201, 0.4996927, 0.2496551, -0.09138012, -0.3671407, 3.518506, 1.11244, -0.4556216, -0.2179426, 131.4955, 20.09258, -0.5143082, -1.37914, 18.23973, -3.074559, -4.307878, 15, 2.327037, 2.403445, 1.208407, 0.2087263, 0.1079113, 0.01762409, 0.01096601, 0.003058818, 2.327409, 0.6901582, -0.2158431, -0.1084117, 1.997378, -0.8126205, 2.214315, -1.975747, 0.4805428, 2.47162, -5.401682, 3.247361, 5.072525, 11.46189, 6.961724, 1.316965, 5.13974, 1.127733, 0.2344416, -0.3793726, 54.96045, -12.89968, 6.385758, 1.832694, -0.05766608, 0.05696128, 121.1104, 1.647903, 2.063983, 0.7363827, 0.2654323, -0.06140719, 221.4088, 218.7113, 11.70177, -26.3534, 2.00316, 0.9388871, 0.965645, 0.2362266]

/** Stellar types of SSE (its `kw`) */
export const TYPE = {
    LOW_MASS_MS: 0,
    MS: 1,
    HERTZSPRUNG_GAP: 2,
    GIANT: 3,
    CORE_HELIUM: 4,
    EARLY_AGB: 5,
    TP_AGB: 6,
    HELIUM_MS: 7,
    HELIUM_HG: 8,
    HELIUM_GIANT: 9,
    HELIUM_WD: 10,
    CO_WD: 11,
    ONE_WD: 12,
    NEUTRON_STAR: 13,
    BLACK_HOLE: 14,
    NONE: 15
}

/** What each type is called, shortest first: `name` for a label, `about` for a sentence */
export const TYPES = [
    { name: 'Red dwarf', about: 'Fuses hydrogen, stirred all through' },
    { name: 'Main sequence', about: 'Fuses hydrogen in its core' },
    { name: 'Subgiant', about: 'Core out of hydrogen, swelling up' },
    { name: 'Red giant', about: 'Burns hydrogen in a shell around a helium core' },
    { name: 'Helium burning', about: 'Fuses helium into carbon in its core' },
    { name: 'Asymptotic giant', about: 'Burns helium and hydrogen in shells, swells again' },
    { name: 'Pulsing giant', about: 'Pulses and blows its envelope away' },
    { name: 'Helium star', about: 'Stripped down to its helium core (Wolf-Rayet)' },
    { name: 'Helium star', about: 'Stripped helium star, burning in a shell' },
    { name: 'Helium giant', about: 'Stripped helium star, swollen' },
    { name: 'White dwarf', about: 'Helium ash, cooling forever' },
    { name: 'White dwarf', about: 'Carbon and oxygen ash, cooling forever' },
    { name: 'White dwarf', about: 'Oxygen and neon ash, cooling forever' },
    { name: 'Neutron star', about: 'Collapsed core, as dense as an atomic nucleus' },
    { name: 'Black hole', about: 'Collapsed so far that not even light gets out' },
    { name: 'Nothing', about: 'Blown apart, nothing left' }
]

export const isRemnant = kw => kw >= 10
export const isWhiteDwarf = kw => kw >= 10 && kw <= 12
export const isGiant = kw => kw >= 3 && kw <= 6

/** Teff in K from L and R in solar units, as SSE works it out */
export const temperature = (lum, r) => 1000 * (1130 * lum / (r * r)) ** 0.25

export const SOLAR_Z = 0.02
export const MIN_MASS = 0.1
export const MAX_MASS = 100
const MCH = 1.44

const DEFAULTS = {
    // Reimers mass-loss coefficient
    neta: 0.5,
    // Mass-loss factor for helium stars
    hewind: 0.5,
    // Most massive neutron star
    mxns: 3,
    // Time step factors on the main sequence; giant branch, core helium burning and AGB; Hertzsprung gap
    pts1: 0.05,
    pts2: 0.01,
    pts3: 0.02
}

/**
 * The formulae for one metallicity `z`. `evolve(mass)` returns a `Track`.
 * Options: `neta` (Reimers wind, 0 to switch winds off), `hewind`, `mxns`, and `resolution` to
 * scale the time steps (smaller is finer).
 */
export function createModel(z = SOLAR_Z, options = {}) {
    const opt = { ...DEFAULTS, ...options }
    if (options.resolution) {
        opt.pts1 *= options.resolution
        opt.pts2 *= options.resolution
        opt.pts3 *= options.resolution
    }
    z = Math.min(0.03, Math.max(1e-4, z))
    const { neta, hewind, mxns } = opt
    const a = new Float64Array(201) // MSCFF: main sequence coefficients
    const g = new Float64Array(201) // GBCFF: giant branch coefficients
    const zpars = new Float64Array(21)

    // ---- zfuncs.f ----

    const lzamsf = m => {
        const mx = Math.sqrt(m)
        return (a[1] * m ** 5 * mx + a[2] * m ** 11) /
            (a[3] + m ** 3 + a[4] * m ** 5 + a[5] * m ** 7 + a[6] * m ** 8 + a[7] * m ** 9 * mx)
    }
    const rzamsf = m => {
        const mx = Math.sqrt(m)
        return ((a[8] * m ** 2 + a[9] * m ** 6) * mx + a[10] * m ** 11 + (a[11] + a[12] * mx) * m ** 19) /
            (a[13] + a[14] * m ** 2 + (a[15] * m ** 8 + m ** 18 + a[16] * m ** 19) * mx)
    }
    const tbgbf = m => (a[17] + a[18] * m ** 4 + a[19] * m ** 5.5 + m ** 7) / (a[20] * m ** 2 + a[21] * m ** 7)
    const thookf = m => Math.max(0.5, 1 - 0.01 * Math.max(a[22] / m ** a[23], a[24] + a[25] / m ** a[26]))
    const ltmsf = m => (a[27] * m ** 3 + a[28] * m ** 4 + a[29] * m ** (a[32] + 1.8)) / (a[30] + a[31] * m ** 5 + m ** a[32])
    const lalphf = m => {
        const mcut = 2
        if (m >= mcut) return (a[33] + a[34] * m ** a[36]) / (m ** 0.4 + a[35] * m ** 1.9)
        if (m <= 0.5) return a[39]
        if (m <= 0.7) return a[39] + ((0.3 - a[39]) / 0.2) * (m - 0.5)
        if (m <= a[37]) return 0.3 + ((a[40] - 0.3) / (a[37] - 0.7)) * (m - 0.7)
        if (m <= a[38]) return a[40] + ((a[41] - a[40]) / (a[38] - a[37])) * (m - a[37])
        return a[41] + ((a[42] - a[41]) / (mcut - a[38])) * (m - a[38])
    }
    const lbetaf = m => {
        let b = Math.max(0, a[43] - a[44] * m ** a[45])
        if (m > a[46] && b > 0) {
            const a1 = a[43] - a[44] * a[46] ** a[45]
            b = Math.max(0, a1 - 10 * a1 * (m - a[46]))
        }
        return b
    }
    const lnetaf = m => Math.min(m <= 1 ? 10 : m >= 1.1 ? 20 : 10 + 100 * (m - 1), a[97])
    const lhookf = (m, mhook) => {
        if (m <= mhook) return 0
        if (m >= a[51]) return Math.min(a[47] / m ** a[48], a[49] / m ** a[50])
        const a2 = Math.min(a[47] / a[51] ** a[48], a[49] / a[51] ** a[50])
        return a2 * ((m - mhook) / (a[51] - mhook)) ** 0.4
    }
    const rtmsf = m => {
        const m2 = a[62] + 0.1
        if (m <= a[62]) return Math.max(1.5 * rzamsf(m), (a[52] + a[53] * m ** a[55]) / (a[54] + m ** a[56]))
        if (m >= m2) return (a[57] * m ** 3 + a[58] * m ** a[61] + a[59] * m ** (a[61] + 1.5)) / (a[60] + m ** 5)
        return a[63] + ((a[64] - a[63]) / 0.1) * (m - a[62])
    }
    const ralphf = m => {
        if (m <= 0.5) return a[73]
        if (m <= 0.65) return a[73] + ((a[74] - a[73]) / 0.15) * (m - 0.5)
        if (m <= a[70]) return a[74] + ((a[75] - a[74]) / (a[70] - 0.65)) * (m - 0.65)
        if (m <= a[71]) return a[75] + ((a[76] - a[75]) / (a[71] - a[70])) * (m - a[70])
        if (m <= a[72]) return (a[65] * m ** a[67]) / (a[66] + m ** a[68])
        const a5 = (a[65] * a[72] ** a[67]) / (a[66] + a[72] ** a[68])
        return a5 + a[69] * (m - a[72])
    }
    const rbetaf = m => {
        const m2 = 2
        const m3 = 16
        let b
        if (m <= 1) b = 1.06
        else if (m <= a[82]) b = 1.06 + ((a[81] - 1.06) / (a[82] - 1)) * (m - 1)
        else if (m <= m2) {
            const b2 = (a[77] * m2 ** 3.5) / (a[78] + m2 ** a[79])
            b = a[81] + ((b2 - a[81]) / (m2 - a[82])) * (m - a[82])
        } else if (m <= m3) b = (a[77] * m ** 3.5) / (a[78] + m ** a[79])
        else {
            const b3 = (a[77] * m3 ** 3.5) / (a[78] + m3 ** a[79])
            b = b3 + a[80] * (m - m3)
        }
        return b - 1
    }
    const rgammf = m => {
        const m1 = 1
        if (m > a[88] + 0.1) return 0
        let b1 = Math.max(0, a[83] + a[84] * (m1 - a[85]) ** a[86])
        let r
        if (m <= m1) r = a[83] + a[84] * Math.abs(m - a[85]) ** a[86]
        else if (m <= a[88]) r = b1 + (a[89] - b1) * ((m - m1) / (a[88] - m1)) ** a[87]
        else {
            if (a[88] > m1) b1 = a[89]
            r = b1 - 10 * b1 * (m - a[88])
        }
        return Math.max(r, 0)
    }
    const rhookf = (m, mhook) => {
        if (m <= mhook) return 0
        if (m <= a[94]) return a[95] * Math.sqrt((m - mhook) / (a[94] - mhook))
        if (m <= 2) {
            const m2 = 2
            const b2 = (a[90] + a[91] * m2 ** 3.5) / (a[92] * m2 ** 3 + m2 ** a[93]) - 1
            return a[95] + (b2 - a[95]) * ((m - a[94]) / (m2 - a[94])) ** a[96]
        }
        return (a[90] + a[91] * m ** 3.5) / (a[92] * m ** 3 + m ** a[93]) - 1
    }
    const lbgbf = m => (g[1] * m ** g[5] + g[2] * m ** g[8]) / (g[3] + g[4] * m ** g[7] + m ** g[6])
    const lbagbf = (m, mhefl) => {
        const a4 = (g[9] * mhefl ** g[10] - g[16]) / (Math.exp(mhefl * g[11]) * g[16])
        if (m < mhefl) return (g[9] * m ** g[10]) / (1 + a4 * Math.exp(m * g[11]))
        return (g[12] + g[13] * m ** (g[15] + 1.8)) / (g[14] + m ** g[15])
    }
    const rgbf = (m, lum) => {
        const a1 = Math.min(g[20] / m ** g[21], g[22] / m ** g[23])
        return a1 * (lum ** g[18] + g[17] * lum ** g[19])
    }
    const ragbf = (m, lum, mhelf) => {
        const m1 = mhelf - 0.2
        const xx = m >= mhelf ? g[24] : m >= m1 ? 1 + 5 * (g[24] - 1) * (m - m1) : 1
        const a4 = xx * g[19]
        let a1
        if (m <= m1) a1 = g[29] + g[30] * m
        else if (m >= mhelf) a1 = Math.min(g[25] / m ** g[26], g[27] / m ** g[28])
        else a1 = g[31] + 5 * (g[32] - g[31]) * (m - m1)
        return a1 * (lum ** g[18] + g[17] * lum ** a4)
    }
    const mctmsf = m => {
        const m525 = m ** 5.25
        return (1.586 + m525) / (2.434 + 1.02 * m525)
    }
    const mcagbf = m => (g[37] + g[35] * m ** g[36]) ** 0.25
    const mcheif = (m, mhefl, mchefl) => {
        const mcbagb = mcagbf(m)
        const a3 = mchefl ** 4 - g[33] * mhefl ** g[34]
        return Math.min(0.95 * mcbagb, (a3 + g[33] * m ** g[34]) ** 0.25)
    }
    const mcgbtf = (t, A, GB, tinf1, tinf2, tx) => t <= tx
        ? ((GB[5] - 1) * A * GB[4] * (tinf1 - t)) ** (1 / (1 - GB[5]))
        : ((GB[6] - 1) * A * GB[3] * (tinf2 - t)) ** (1 / (1 - GB[6]))
    const lgbtf = (t, A, GB, tinf1, tinf2, tx) => t <= tx
        ? GB[4] * ((GB[5] - 1) * A * GB[4] * (tinf1 - t)) ** (GB[5] / (1 - GB[5]))
        : GB[3] * ((GB[6] - 1) * A * GB[3] * (tinf2 - t)) ** (GB[6] / (1 - GB[6]))
    const mcgbf = (lum, GB, lx) => lum <= lx ? (lum / GB[4]) ** (1 / GB[5]) : (lum / GB[3]) ** (1 / GB[6])
    const lmcgbf = (mc, GB) => mc <= GB[7] ? GB[4] * mc ** GB[5] : GB[3] * mc ** GB[6]
    const lheif = (m, mhefl) => m < mhefl
        ? (g[38] * m ** g[39]) / (1 + g[41] * Math.exp(m * g[40]))
        : (g[42] + g[43] * m ** 3.8) / (g[44] + m ** 2)
    const lhef = m => (g[45] + g[46] * m ** (g[48] + 0.1)) / (g[47] + m ** g[48])
    const rminf = m => {
        const mx = m ** g[53]
        return (g[49] * m + (g[50] * m) ** g[52] * mx) / (g[51] + mx)
    }
    const themsf = m => (0.4129 + 18.81 * m ** 4 + 1.853 * m ** 6) / m ** 6.5
    const thef = (m, mc, mhefl) => {
        if (m <= mhefl) {
            const mm = Math.max((mhefl - m) / (mhefl - mc), 1e-12)
            return (g[54] + (themsf(mc) - g[54]) * mm ** g[55]) * (1 + g[57] * Math.exp(m * g[56]))
        }
        const mm = m ** 5
        return (g[58] * m ** g[61] + g[59] * mm) / (g[60] + mm)
    }
    const tblf = (m, mhefl, mfgb) => {
        const mr = mhefl / mfgb
        let t
        if (m <= mfgb) {
            const m1 = m / mfgb
            const m2 = Math.max(Math.log10(m1) / Math.log10(mr), 1e-12)
            t = g[64] * m1 ** g[63] + g[65] * m2 ** g[62]
        } else {
            const r1 = Math.max(1 - rminf(m) / ragbf(m, lheif(m, mhefl), mhefl), 1e-12)
            t = g[66] * m ** g[67] * r1 ** g[68]
        }
        t = Math.min(1, Math.max(0, t))
        return t < 1e-10 ? 0 : t
    }
    const lzhef = m => {
        const m15 = m * Math.sqrt(m)
        return (1.5262e4 * m ** (41 / 4)) / (0.0469 + m ** 6 * (31.18 + m15 * (29.54 + m15)))
    }
    const rzhef = m => (0.2391 * m ** 4.6) / (0.0065 + (0.162 + m) * m ** 3)
    const lzahbf = (m, mc, mhefl) => {
        const a5 = lzhef(mc)
        const a4 = (g[69] + a5 - g[74]) / ((g[74] - a5) * Math.exp(g[71] * mhefl))
        const mm = Math.max((m - mc) / (mhefl - mc), 1e-12)
        return a5 + ((1 + g[72]) * g[69] * mm ** g[70]) / ((1 + g[72] * mm ** g[73]) * (1 + a4 * Math.exp(m * g[71])))
    }
    const rzahbf = (m, mc, mhefl) => {
        const rx = rzhef(mc)
        const ry = rgbf(m, lzahbf(m, mc, mhefl))
        const mm = Math.max((m - mc) / (mhefl - mc), 1e-12)
        const f = ((1 + g[76]) * mm ** g[75]) / (1 + g[76] * mm ** g[77])
        return (1 - f) * rx + f * ry
    }
    const rhehgf = (m, lum, rx, lx) => {
        const cm = (2e-3 * m ** 2.5) / (2 + m ** 5)
        return rx * (lum / lx) ** 0.2 + 0.02 * (Math.exp(cm * lum) - Math.exp(cm * lx))
    }
    const rhegbf = lum => 0.08 * lum ** 0.75
    const lpertf = (m, mew) => {
        const b = 0.002 * Math.max(1, 2.5 / m)
        return ((1 + b ** 3) * (mew / b) ** 3) / (1 + (mew / b) ** 3)
    }
    const rpertf = (m, mew, r, rc) => {
        if (mew <= 0) return 0
        const b = 0.006 * Math.max(1, 2.5 / m)
        const fac = Math.min(0.1 / Math.log(r / rc), -14 / Math.log10(mew))
        return ((1 + b ** 3) * (mew / b) ** 3 * mew ** fac) / (1 + (mew / b) ** 3)
    }

    // ---- zcnsts.f ----

    {
        const lzs = Math.log10(z / 0.02)
        const lz = Math.log10(z)
        const lzd = lzs + 1
        const p4 = (x, i) => x[i] + lzs * (x[i + 1] + lzs * (x[i + 2] + lzs * (x[i + 3] + lzs * x[i + 4])))
        const p3 = (x, i) => x[i] + lzs * (x[i + 1] + lzs * (x[i + 2] + lzs * x[i + 3]))
        const p2 = (x, i) => x[i] + lzs * (x[i + 1] + lzs * x[i + 2])
        const c = [0, 3.040581e-1, 8.049509e-2, 8.967485e-2, 8.780198e-2, 2.21917e-2]

        zpars[1] = 1.0185 + lzs * (0.16015 + lzs * 0.0892)
        zpars[2] = 1.995 + lzs * (0.25 + lzs * 0.087)
        zpars[3] = (16.5 * z ** 0.06) / (1 + (1e-4 / z) ** 1.27)
        zpars[4] = Math.max(6.11044 + 1.02167 * lzs, 5)
        zpars[5] = zpars[4] + 1.8
        zpars[6] = 5.37 + lzs * 0.135
        zpars[7] = c[1] + lzs * (c[2] + lzs * (c[3] + lzs * (c[4] + lzs * c[5])))
        zpars[8] = Math.max(0.95, Math.max(0.95 - (10 / 3) * (z - 0.01), Math.min(0.99, 0.98 - (100 / 7) * (z - 0.001))))

        // Lzams
        for (let k = 0; k < 7; k++) a[1 + k] = p4(XZ, 1 + 5 * k)
        // Rzams
        a[8] = p4(XZ, 36)
        a[9] = p4(XZ, 41)
        a[10] = p4(XZ, 46)
        a[11] = p4(XZ, 51)
        a[12] = p4(XZ, 56)
        a[13] = XZ[61]
        a[14] = p4(XZ, 62)
        a[15] = p4(XZ, 67)
        a[16] = p4(XZ, 72)
        // Tbgb
        a[17] = p3(XT, 1)
        a[18] = p3(XT, 5)
        a[19] = p3(XT, 9)
        a[20] = p3(XT, 13)
        a[21] = XT[17]
        // Thook
        a[22] = p3(XT, 18)
        a[23] = XT[22]
        a[24] = p3(XT, 23)
        a[25] = p3(XT, 27)
        a[26] = XT[31]
        // Ltms
        a[27] = p4(XL, 1)
        a[28] = p4(XL, 6)
        a[29] = p3(XL, 11)
        a[30] = p4(XL, 15)
        a[27] *= a[30]
        a[28] *= a[30]
        a[31] = p3(XL, 20)
        a[32] = p3(XL, 24)
        // Lalpha
        let m2 = 2
        a[33] = p3(XL, 28)
        a[34] = p3(XL, 32)
        a[35] = p3(XL, 36)
        a[36] = p3(XL, 40)
        a[37] = Math.max(0.9, 1.1064 + lzs * (0.415 + 0.18 * lzs))
        a[38] = Math.max(1, 1.19 + lzs * (0.377 + 0.176 * lzs))
        if (z > 0.01) {
            a[37] = Math.min(a[37], 1)
            a[38] = Math.min(a[38], 1.1)
        }
        a[39] = Math.max(0.145, 0.0977 - lzs * (0.231 + 0.0753 * lzs))
        a[40] = Math.min(0.24 + lzs * (0.18 + 0.595 * lzs), 0.306 + 0.053 * lzs)
        a[41] = Math.min(0.33 + lzs * (0.132 + 0.218 * lzs), 0.3625 + 0.062 * lzs)
        a[42] = (a[33] + a[34] * m2 ** a[36]) / (m2 ** 0.4 + a[35] * m2 ** 1.9)
        // Lbeta
        a[43] = p4(XL, 44)
        a[44] = p4(XL, 49)
        a[45] = p2(XL, 54)
        a[46] = Math.min(1.4, 1.5135 + 0.3769 * lzs)
        a[46] = Math.max(0.6355 - 0.4192 * lzs, Math.max(1.25, a[46]))
        // Lhook
        a[47] = p3(XL, 57)
        a[48] = p3(XL, 61)
        a[49] = p3(XL, 65)
        a[50] = p3(XL, 69)
        a[51] = Math.min(1.4, 1.5135 + 0.3769 * lzs)
        a[51] = Math.max(0.6355 - 0.4192 * lzs, Math.max(1.25, a[51]))
        // Rtms
        a[52] = p4(XR, 1)
        a[53] = p4(XR, 6)
        a[54] = p4(XR, 11)
        a[55] = p3(XR, 16)
        a[56] = p3(XR, 20)
        a[52] *= a[54]
        a[53] *= a[54]
        a[57] = XR[24]
        a[58] = p3(XR, 25)
        a[59] = p3(XR, 29)
        a[60] = p3(XR, 33)
        a[61] = p3(XR, 37)
        a[62] = Math.max(0.097 - 0.1072 * (lz + 3), Math.max(0.097, Math.min(0.1461, 0.1461 + 0.1237 * (lz + 2))))
        a[62] = 10 ** a[62]
        m2 = a[62] + 0.1
        a[63] = (a[52] + a[53] * a[62] ** a[55]) / (a[54] + a[62] ** a[56])
        a[64] = (a[57] * m2 ** 3 + a[58] * m2 ** a[61] + a[59] * m2 ** (a[61] + 1.5)) / (a[60] + m2 ** 5)
        // Ralpha
        a[65] = p3(XR, 41)
        a[66] = p3(XR, 45)
        a[67] = p3(XR, 49)
        a[68] = p3(XR, 53)
        a[69] = p4(XR, 57)
        a[70] = Math.max(0.9, Math.min(1, 1.116 + 0.166 * lzs))
        a[71] = Math.max(1.477 + 0.296 * lzs, Math.min(1.6, -0.308 - 1.046 * lzs))
        a[71] = Math.max(0.8, Math.min(0.8 - 2 * lzs, a[71]))
        a[72] = p2(XR, 62)
        a[73] = Math.max(0.065, 0.0843 - lzs * (0.0475 + 0.0352 * lzs))
        a[74] = 0.0736 + lzs * (0.0749 + 0.04426 * lzs)
        if (z < 0.004) a[74] = Math.min(0.055, a[74])
        a[75] = Math.max(0.091, Math.min(0.121, 0.136 + 0.0352 * lzs))
        a[76] = (a[65] * a[71] ** a[67]) / (a[66] + a[71] ** a[68])
        if (a[70] > a[71]) {
            a[70] = a[71]
            a[75] = a[76]
        }
        // Rbeta
        a[77] = p3(XR, 65)
        a[78] = p3(XR, 69)
        a[79] = p3(XR, 73)
        a[80] = p3(XR, 77)
        a[81] = XR[81] + lzs * (XR[82] + lzs * lzs * XR[83])
        if (z > 0.01) a[81] = Math.max(a[81], 0.95)
        a[82] = Math.max(1.4, Math.min(1.6, 1.6 + lzs * (0.764 + 0.3322 * lzs)))
        // Rgamma
        a[83] = Math.max(p3(XR, 84), p2(XR, 96))
        a[84] = Math.min(0, p3(XR, 88))
        a[84] = Math.max(a[84], p2(XR, 99))
        a[85] = p3(XR, 92)
        a[85] = Math.max(0, Math.min(a[85], 7.454 + 9.046 * lzs))
        a[86] = Math.min(XR[102] + lzs * XR[103], Math.max(2, -13.3 - 18.6 * lzs))
        a[87] = Math.min(1.5, Math.max(0.4, 2.493 + 1.1475 * lzs))
        a[88] = Math.max(1, Math.min(1.27, 0.8109 - 0.6282 * lzs))
        a[88] = Math.max(a[88], 0.6355 - 0.4192 * lzs)
        a[89] = Math.max(5.85542e-2, -0.2711 - lzs * (0.5756 + 0.0838 * lzs))
        // Rhook
        a[90] = p3(XR, 104)
        a[91] = p3(XR, 108)
        a[92] = p3(XR, 112)
        a[93] = p3(XR, 116)
        a[94] = Math.min(1.25, Math.max(1.1, 1.9848 + lzs * (1.1386 + 0.3564 * lzs)))
        a[95] = 0.063 + lzs * (0.0481 + 0.00984 * lzs)
        a[96] = Math.min(1.3, Math.max(0.45, 1.2 + 2.45 * lzs))
        // Lneta
        a[97] = z > 0.0009 ? 10 : 20

        // Lbgb
        g[1] = p3(XG, 1)
        g[2] = p3(XG, 5)
        g[3] = p3(XG, 9)
        g[4] = p3(XG, 13)
        g[5] = p2(XG, 17)
        g[6] = p2(XG, 20)
        g[3] = g[3] ** g[6]
        g[7] = XG[23]
        g[8] = XG[24]
        // Lbagb (g[16] is set below)
        g[9] = p2(XG, 25)
        g[10] = p2(XG, 28)
        g[11] = 15
        g[12] = p3(XG, 31)
        g[13] = p3(XG, 35)
        g[14] = p3(XG, 39)
        g[15] = XG[43] + lzs * XG[44]
        g[12] = g[12] ** g[15]
        g[14] = g[14] ** g[15]
        g[16] = 1
        // Rgb
        g[17] = 10 ** (-4.6739 - 0.9394 * lz)
        g[17] = Math.max(g[17], -0.04167 + 55.67 * z)
        g[17] = Math.min(g[17], 0.4771 - 9329.21 * z ** 2.94)
        g[18] = Math.min(0.54, 0.397 + lzs * (0.28826 + 0.5293 * lzs))
        g[19] = 10 ** Math.max(-0.1451, -2.2794 - lz * (1.5175 + 0.254 * lz))
        if (z > 0.004) g[19] = Math.max(g[19], 0.7307 + 14265.1 * z ** 3.395)
        g[20] = XG[45] + lzs * (XG[46] + lzs * (XG[47] + lzs * (XG[48] + lzs * (XG[49] + lzs * XG[50]))))
        g[21] = p4(XG, 51)
        g[22] = XG[56] + lzs * (XG[57] + lzs * (XG[58] + lzs * (XG[59] + lzs * (XG[60] + lzs * XG[61]))))
        g[23] = p4(XG, 62)
        // Ragb
        g[24] = Math.min(0.99164 - 743.123 * z ** 2.83, 1.0422 + lzs * (0.13156 + 0.045 * lzs))
        g[25] = XG[67] + lzs * (XG[68] + lzs * (XG[69] + lzs * (XG[70] + lzs * (XG[71] + lzs * XG[72]))))
        g[26] = p4(XG, 73)
        g[27] = XG[78] + lzs * (XG[79] + lzs * (XG[80] + lzs * (XG[81] + lzs * (XG[82] + lzs * XG[83]))))
        g[28] = p4(XG, 84)
        g[29] = XG[89] + lzs * (XG[90] + lzs * (XG[91] + lzs * (XG[92] + lzs * (XG[93] + lzs * XG[94]))))
        g[30] = XG[95] + lzs * (XG[96] + lzs * (XG[97] + lzs * (XG[98] + lzs * (XG[99] + lzs * XG[100]))))
        const m1 = zpars[2] - 0.2
        g[31] = g[29] + g[30] * m1
        g[32] = Math.min(g[25] / zpars[2] ** g[26], g[27] / zpars[2] ** g[28])
        // Mchei
        g[33] = XG[101] ** 4
        g[34] = XG[102] * 4
        // Mcagb
        g[35] = p3(XG, 103)
        g[36] = p3(XG, 107)
        g[37] = XG[111] + lzs * XG[112]
        g[35] = g[35] ** 4
        g[36] = g[36] * 4
        g[37] = g[37] ** 4
        // Lhei (g[41] is set below)
        g[38] = XH[1] + lzs * XH[2]
        g[39] = XH[3] + lzs * XH[4]
        g[40] = XH[5]
        g[41] = -1
        g[42] = p2(XH, 6)
        g[43] = p2(XH, 9)
        g[44] = p2(XH, 12)
        g[42] = g[42] ** 2
        g[44] = g[44] ** 2
        // Lhe
        g[45] = p2(XH, 15)
        g[46] = lzs > -1 ? 1 - XH[19] * (lzs + 1) ** XH[18] : 1
        g[47] = p2(XH, 20)
        g[48] = p2(XH, 23)
        g[45] = g[45] ** g[48]
        g[47] = g[47] ** g[48]
        g[46] = g[46] / zpars[3] ** 0.1 + (g[46] * g[47] - g[45]) / zpars[3] ** (g[48] + 0.1)
        // Rmin
        g[49] = p3(XH, 26)
        g[50] = p3(XH, 30)
        g[51] = p3(XH, 34)
        g[52] = 5 + XH[38] * z ** XH[39]
        g[53] = p3(XH, 40)
        g[49] = g[49] ** g[53]
        g[51] = g[51] ** (2 * g[53])
        // The (g[57] is set below)
        g[54] = p3(XH, 44)
        g[55] = p2(XH, 48)
        g[55] = Math.max(g[55], 1)
        g[56] = XH[51]
        g[57] = -1
        g[58] = p3(XH, 52)
        g[59] = p3(XH, 56)
        g[60] = p3(XH, 60)
        g[61] = XH[64] + lzs * XH[65]
        g[58] = g[58] ** g[61]
        g[60] = g[60] ** 5
        // Tbl
        let dum1 = zpars[2] / zpars[3]
        g[62] = XH[66] + lzs * XH[67]
        g[62] = -g[62] * Math.log10(dum1)
        g[63] = XH[68]
        g[64] = lzd > 0 ? 1 - lzd * (XH[69] + lzd * (XH[70] + lzd * XH[71])) : 1
        g[65] = 1 - g[64] * dum1 ** g[63]
        g[66] = 1 - lzd * (XH[77] + lzd * (XH[78] + lzd * XH[79]))
        g[67] = p3(XH, 72)
        g[68] = XH[76]
        // Lzahb
        g[69] = p2(XH, 80)
        g[70] = p2(XH, 83)
        g[71] = 15
        g[72] = XH[86]
        g[73] = XH[87]
        // Rzahb
        g[75] = p3(XH, 88)
        g[76] = p3(XH, 92)
        g[77] = p3(XH, 96)

        // Finish the functions that need to be continuous across Mhef
        const mhefl = 0
        g[16] = lbagbf(zpars[2], mhefl)
        dum1 = 0
        const lhefl = lheif(zpars[2], mhefl)
        g[41] = (g[38] * zpars[2] ** g[39] - lhefl) / (Math.exp(zpars[2] * g[40]) * lhefl)
        const thefl = thef(zpars[2], dum1, mhefl) * tbgbf(zpars[2])
        g[57] = (thefl - g[54]) / (g[54] * Math.exp(g[56] * zpars[2]))
        const rb = ragbf(zpars[3], lheif(zpars[3], zpars[2]), mhefl)
        const rr = Math.max(1 - rminf(zpars[3]) / rb, 1e-12)
        g[66] = g[66] / (zpars[3] ** g[67] * rr ** g[68])
        g[74] = lhefl * lhef(zpars[2])

        const s = star(0, zpars[2], zpars[2])
        zpars[9] = mcgbf(s.lums[3], s.GB, s.lums[6])
        zpars[10] = mcgbf(s.lums[4], s.GB, s.lums[6])
        zpars[11] = 0.76 - 3 * z
        zpars[12] = 0.24 + 2 * z
        zpars[13] = rminf(zpars[2]) / rgbf(zpars[2], lzahbf(zpars[2], zpars[9], zpars[2]))
        zpars[14] = z ** 0.4
    }

    // ---- star.f: landmark timescales (Myr) and luminosities ----

    function star(kw, mass, mt) {
        const tscls = new Float64Array(21)
        const lums = new Float64Array(11)
        const GB = new Float64Array(11)
        let tm = 0
        let tn = 0
        if (mass > 100) mass = 100

        if (kw >= 7 && kw <= 9) {
            // Helium star main sequence
            tm = themsf(mass)
            tscls[1] = tm
            lums[1] = lzhef(mass)
            const am = Math.max(0, 0.85 - 0.08 * mass)
            lums[2] = lums[1] * (1 + 0.45 + am)
            GB[8] = 8e-5
            GB[3] = 4.1e4
            GB[4] = 5.5e4 / (1 + 0.4 * mass ** 4)
            GB[5] = 5
            GB[6] = 3
            GB[7] = (GB[3] / GB[4]) ** (1 / (GB[5] - GB[6]))
            lums[6] = GB[4] * GB[7] ** GB[5]
            const mc1 = mcgbf(lums[2], GB, lums[6])
            tscls[4] = tm + (1 / ((GB[5] - 1) * GB[8] * GB[4])) * mc1 ** (1 - GB[5])
            tscls[6] = tscls[4] - (tscls[4] - tm) * (GB[7] / mc1) ** (1 - GB[5])
            tscls[5] = tscls[6] + (1 / ((GB[6] - 1) * GB[8] * GB[3])) * GB[7] ** (1 - GB[6])
            let mtc = Math.min(mt, 1.45 * mt - 0.31)
            if (mtc <= 0) mtc = mt
            const mcmax = Math.min(mtc, Math.max(MCH, 0.773 * mass - 0.35))
            if (mcmax <= GB[7]) tscls[14] = tscls[4] - (1 / ((GB[5] - 1) * GB[8] * GB[4])) * mcmax ** (1 - GB[5])
            else tscls[14] = tscls[5] - (1 / ((GB[6] - 1) * GB[8] * GB[3])) * mcmax ** (1 - GB[6])
            tscls[14] = Math.max(tscls[14], tm)
            tn = tscls[14]
            return { tm, tn, tscls, lums, GB }
        }
        if (kw >= 10) {
            tm = 1e10
            tscls[1] = tm
            tn = 1e10
            return { tm, tn, tscls, lums, GB }
        }

        // MS and BGB times
        tscls[1] = tbgbf(mass)
        tm = Math.max(zpars[8], thookf(mass)) * tscls[1]
        lums[1] = lzamsf(mass)
        lums[2] = ltmsf(mass)
        // Giant branch parameters
        GB[1] = 10 ** Math.max(-4.8, Math.min(-5.7 + 0.8 * mass, -4.1 + 0.14 * mass))
        GB[2] = 1.27e-5
        GB[8] = 8e-5
        GB[3] = Math.max(3e4, 500 + 1.75e4 * mass ** 0.6)
        if (mass <= 2) {
            GB[4] = zpars[6]
            GB[5] = 6
            GB[6] = 3
        } else if (mass < 2.5) {
            const dx = zpars[6] - (0.975 * zpars[6] - 0.18 * 2.5)
            GB[4] = zpars[6] - (dx * (mass - 2)) / 0.5
            GB[5] = 6 - (mass - 2) / 0.5
            GB[6] = 3 - (mass - 2) / 0.5
        } else {
            GB[4] = Math.max(-1, 0.5 * zpars[6] - 0.06 * mass)
            GB[4] = Math.max(GB[4], 0.975 * zpars[6] - 0.18 * mass)
            GB[5] = 5
            GB[6] = 2
        }
        GB[4] = 10 ** GB[4]
        GB[7] = (GB[3] / GB[4]) ** (1 / (GB[5] - GB[6]))
        lums[6] = GB[4] * GB[7] ** GB[5]
        lums[4] = lheif(mass, zpars[2])
        lums[7] = lbagbf(mass, zpars[2])

        if (mass < 0.1 && kw <= 1) {
            tscls[2] = 1.1 * tscls[1]
            tscls[3] = 0.1 * tscls[1]
            lums[3] = lbgbf(mass)
            tn = 1e10
            return { tm, tn, tscls, lums, GB }
        }

        let tgb = 0
        if (mass <= zpars[3]) {
            lums[3] = lbgbf(mass)
            tscls[4] = tscls[1] + (1 / ((GB[5] - 1) * GB[1] * GB[4])) * (GB[4] / lums[3]) ** ((GB[5] - 1) / GB[5])
            tscls[6] = tscls[4] - (tscls[4] - tscls[1]) * (lums[3] / lums[6]) ** ((GB[5] - 1) / GB[5])
            tscls[5] = tscls[6] + (1 / ((GB[6] - 1) * GB[1] * GB[3])) * (GB[3] / lums[6]) ** ((GB[6] - 1) / GB[6])
            if (lums[4] <= lums[6]) tscls[2] = tscls[4] - (1 / ((GB[5] - 1) * GB[1] * GB[4])) * (GB[4] / lums[4]) ** ((GB[5] - 1) / GB[5])
            else tscls[2] = tscls[5] - (1 / ((GB[6] - 1) * GB[1] * GB[3])) * (GB[3] / lums[4]) ** ((GB[6] - 1) / GB[6])
            tgb = tscls[2] - tscls[1]
            if (mass <= zpars[2]) {
                const mc1 = mcgbf(lums[4], GB, lums[6])
                lums[5] = lzahbf(mass, mc1, zpars[2])
                tscls[3] = thef(mass, mc1, zpars[2])
            } else {
                lums[5] = lhef(mass) * lums[4]
                tscls[3] = thef(mass, 1, zpars[2]) * tscls[1]
            }
        } else {
            // No giant branch: tscls[1] is the time of helium ignition
            tscls[2] = tscls[1]
            tscls[3] = thef(mass, 1, zpars[2]) * tscls[1]
            lums[5] = lums[7]
            lums[3] = lums[4]
        }

        // Core mass at the BGB
        if (mass <= zpars[2]) GB[9] = mcgbf(lums[3], GB, lums[6])
        else if (mass <= zpars[3]) GB[9] = mcheif(mass, zpars[2], zpars[9])
        else GB[9] = mcheif(mass, zpars[2], zpars[10])

        // FAGB time parameters
        const tbagb = tscls[2] + tscls[3]
        tscls[7] = tbagb + (1 / ((GB[5] - 1) * GB[8] * GB[4])) * (GB[4] / lums[7]) ** ((GB[5] - 1) / GB[5])
        tscls[9] = tscls[7] - (tscls[7] - tbagb) * (lums[7] / lums[6]) ** ((GB[5] - 1) / GB[5])
        tscls[8] = tscls[9] + (1 / ((GB[6] - 1) * GB[8] * GB[3])) * (GB[3] / lums[6]) ** ((GB[6] - 1) / GB[6])

        // Ltp and ttp from Mc,He,tp
        const mcbagb = mcagbf(mass)
        let mc1 = mcbagb
        // Dredge-up at Ltp lowers Mc,He
        if (mc1 >= 0.8 && mc1 < 2.25) mc1 = 0.44 * mc1 + 0.448
        lums[8] = lmcgbf(mc1, GB)
        if (mc1 <= GB[7]) tscls[13] = tscls[7] - (1 / ((GB[5] - 1) * GB[8] * GB[4])) * mc1 ** (1 - GB[5])
        else tscls[13] = tscls[8] - (1 / ((GB[6] - 1) * GB[8] * GB[3])) * mc1 ** (1 - GB[6])

        // SAGB time parameters
        if (mc1 <= GB[7]) {
            tscls[10] = tscls[13] + (1 / ((GB[5] - 1) * GB[2] * GB[4])) * (GB[4] / lums[8]) ** ((GB[5] - 1) / GB[5])
            tscls[12] = tscls[10] - (tscls[10] - tscls[13]) * (lums[8] / lums[6]) ** ((GB[5] - 1) / GB[5])
            tscls[11] = tscls[12] + (1 / ((GB[6] - 1) * GB[2] * GB[3])) * (GB[3] / lums[6]) ** ((GB[6] - 1) / GB[6])
        } else {
            tscls[10] = tscls[7]
            tscls[12] = tscls[9]
            tscls[11] = tscls[13] + (1 / ((GB[6] - 1) * GB[2] * GB[3])) * (GB[3] / lums[8]) ** ((GB[6] - 1) / GB[6])
        }

        // When Mc,C reaches Mc,C,max on the AGB
        const tau = tscls[2] + tscls[3]
        const mc2 = mcgbtf(tau, GB[8], GB, tscls[7], tscls[8], tscls[9])
        let mcmax = Math.max(Math.max(MCH, 0.773 * mcbagb - 0.35), 1.05 * mc2)
        if (mcmax <= mc1) {
            if (mcmax <= GB[7]) tscls[14] = tscls[7] - (1 / ((GB[5] - 1) * GB[8] * GB[4])) * mcmax ** (1 - GB[5])
            else tscls[14] = tscls[8] - (1 / ((GB[6] - 1) * GB[8] * GB[3])) * mcmax ** (1 - GB[6])
        } else {
            // On the SAGB: raise mcmax for any third dredge-up
            const lambda = Math.min(0.9, 0.3 + 0.001 * mass ** 5)
            mcmax = (mcmax - lambda * mc1) / (1 - lambda)
            if (mcmax <= GB[7]) tscls[14] = tscls[10] - (1 / ((GB[5] - 1) * GB[2] * GB[4])) * mcmax ** (1 - GB[5])
            else tscls[14] = tscls[11] - (1 / ((GB[6] - 1) * GB[2] * GB[3])) * mcmax ** (1 - GB[6])
        }
        tscls[14] = Math.max(tbagb, tscls[14])
        if (mass >= 100) {
            tn = tscls[2]
            return { tm, tn, tscls, lums, GB }
        }

        // Nuclear timescale: when Mc reaches Mt without further mass loss
        if (Math.abs(mt - mcbagb) < 1e-14 && kw < 5) tn = tbagb
        else if (mt > mcbagb || (mt >= mc1 && kw > 4)) {
            let m = mt
            if (kw === 6) {
                const lambda = Math.min(0.9, 0.3 + 0.001 * mass ** 5)
                m = (mt - lambda * mc1) / (1 - lambda)
            }
            if (m <= GB[7]) tn = tscls[10] - (1 / ((GB[5] - 1) * GB[2] * GB[4])) * m ** (1 - GB[5])
            else tn = tscls[11] - (1 / ((GB[6] - 1) * GB[2] * GB[3])) * m ** (1 - GB[6])
        } else if (mass > zpars[3]) {
            const m1 = mcheif(mass, zpars[2], zpars[10])
            tn = mt <= m1 ? tscls[2] : tscls[2] + tscls[3] * ((mt - m1) / (mcbagb - m1))
        } else if (mass <= zpars[2]) {
            const m1 = mcgbf(lums[3], GB, lums[6])
            const m2 = mcgbf(lums[4], GB, lums[6])
            if (mt <= m1) tn = tscls[1]
            else if (mt <= m2) {
                if (mt <= GB[7]) tn = tscls[4] - (1 / ((GB[5] - 1) * GB[1] * GB[4])) * mt ** (1 - GB[5])
                else tn = tscls[5] - (1 / ((GB[6] - 1) * GB[1] * GB[3])) * mt ** (1 - GB[6])
            } else tn = tscls[2] + tscls[3] * ((mt - m2) / (mcbagb - m2))
        } else {
            const m1 = mcheif(mass, zpars[2], zpars[9])
            const m2 = mcheif(mass, zpars[2], zpars[10])
            if (mt <= m1) tn = tscls[1]
            else if (mt <= m2) tn = tscls[1] + tgb * ((mt - m1) / (m2 - m1))
            else tn = tscls[2] + tscls[3] * ((mt - m2) / (mcbagb - m2))
        }
        tn = Math.min(tn, tscls[14])
        return { tm, tn, tscls, lums, GB }
    }

    // ---- hrdiag.f: type, luminosity, radius and core mass at age s.aj ----
    // `s` holds mass (initial, or effective after mass loss), aj (age in Myr), mt (current mass),
    // kw and the output of star(); they may all change, as in the Fortran. Returns r, lum, mc, rc.

    const restar = s => Object.assign(s, star(s.kw, s.mass, s.mt))

    function hrdiag(s, mcIn) {
        const mlp = 12
        const tiny = 1e-14
        const taumin = 5e-8
        const lum0 = 7e4
        const kap = -0.5
        const ahe = 4
        const aco = 16
        let mc = mcIn
        let r = 0
        let lum = 0
        let rc = 0
        let rg = 0
        let lx = 0
        let rx = 0
        let mcx = 0
        let mtc = 0
        let rzams = 0
        let rtms = 0
        const mass0 = s.mass
        if (mass0 > 100) s.mass = 100
        const mt0 = s.mt
        if (mt0 > 100) s.mt = 100

        if (s.kw <= 6) {
            const { tscls, lums, GB } = s
            const tbagb = tscls[2] + tscls[3]
            const thg = tscls[1] - s.tm
            rzams = rzamsf(s.mass)
            rtms = rtmsf(s.mass)
            const mass = s.mass
            const mt = s.mt
            const aj = s.aj

            if (aj < tscls[1]) {
                rg = rgbf(mt, lums[3])
                if (aj < s.tm) {
                    // Main sequence
                    mc = 0
                    const tau = aj / s.tm
                    const thook = thookf(mass) * tscls[1]
                    const zeta = 0.01
                    const tau1 = Math.min(1, aj / thook)
                    const tau2 = Math.max(0, Math.min(1, (aj - (1 - zeta) * thook) / (zeta * thook)))
                    const dell = lhookf(mass, zpars[1])
                    let dtau = tau1 ** 2 - tau2 ** 2
                    let alpha = lalphf(mass)
                    let beta = lbetaf(mass)
                    const eta = lnetaf(mass)
                    const lxx = Math.log10(lums[2] / lums[1])
                    let xx = tau > taumin
                        ? alpha * tau + beta * tau ** eta + (lxx - alpha - beta) * tau ** 2 - dell * dtau
                        : alpha * tau + (lxx - alpha) * tau ** 2 - dell * dtau
                    lum = lums[1] * 10 ** xx
                    const delr = rhookf(mass, zpars[1])
                    dtau = tau1 ** 3 - tau2 ** 3
                    alpha = ralphf(mass)
                    beta = rbetaf(mass)
                    const gamma = rgammf(mass)
                    const rxx = Math.log10(rtms / rzams)
                    xx = tau > taumin
                        ? alpha * tau + beta * tau ** 10 + gamma * tau ** 40 + (rxx - alpha - beta - gamma) * tau ** 3 - delr * dtau
                        : alpha * tau + (rxx - alpha) * tau ** 3 - delr * dtau
                    r = rzams * 10 ** xx
                    if (mass < zpars[1] - 0.3) {
                        s.kw = 0
                        // Low-mass MS stars are partly degenerate
                        const rdgen = 0.0258 * (1 + zpars[11]) ** (5 / 3) * mass ** (-1 / 3)
                        r = Math.max(rdgen, r)
                    } else s.kw = 1
                } else {
                    // Hertzsprung gap
                    mcx = mc
                    if (mass <= zpars[2]) mc = mcgbf(lums[3], GB, lums[6])
                    else if (mass <= zpars[3]) mc = mcheif(mass, zpars[2], zpars[9])
                    else mc = mcheif(mass, zpars[2], zpars[10])
                    const eta = mctmsf(mass)
                    const tau = (aj - s.tm) / thg
                    mc = ((1 - tau) * eta + tau) * mc
                    mc = Math.max(mc, mcx)
                    if (mc >= mt) {
                        s.aj = 0
                        if (mass > zpars[2]) {
                            // Zero-age helium star
                            mc = 0
                            s.mass = mt
                            s.kw = 7
                            restar(s)
                        } else {
                            // Zero-age helium white dwarf
                            mc = mt
                            s.mass = mt
                            s.kw = 10
                        }
                    } else {
                        lum = lums[2] * (lums[3] / lums[2]) ** tau
                        let rxx
                        if (mass <= zpars[3]) rxx = rg
                        else {
                            // He ignition and the end of the HG happen at Rmin
                            const rmin = rminf(mass)
                            const ry = ragbf(mt, lums[4], zpars[2])
                            rxx = Math.min(rmin, ry)
                            if (mass <= mlp) {
                                const texp = Math.log(mass / mlp) / Math.log(zpars[3] / mlp)
                                rxx = rmin * (rg / rmin) ** texp
                            }
                            const tau2 = tblf(mass, zpars[2], zpars[3])
                            if (tau2 < tiny) rxx = ry
                        }
                        r = rtms * (rxx / rtms) ** tau
                        s.kw = 2
                    }
                }
            } else if (aj < tscls[2]) {
                // Red giant
                s.kw = 3
                lum = lgbtf(aj, GB[1], GB, tscls[4], tscls[5], tscls[6])
                if (mass <= zpars[2]) mc = mcgbf(lum, GB, lums[6])
                else {
                    const tau = (aj - tscls[1]) / (tscls[2] - tscls[1])
                    mcx = mcheif(mass, zpars[2], zpars[9])
                    const mcy = mcheif(mass, zpars[2], zpars[10])
                    mc = mcx + (mcy - mcx) * tau
                }
                r = rgbf(mt, lum)
                rg = r
                if (mc >= mt) {
                    s.aj = 0
                    if (mass > zpars[2]) {
                        mc = 0
                        s.mass = mt
                        s.kw = 7
                        restar(s)
                    } else {
                        mc = mt
                        s.mass = mt
                        s.kw = 10
                    }
                }
            } else if (aj < tbagb) {
                // Core helium burning
                if (s.kw === 3 && mass <= zpars[2]) {
                    s.mass = mt
                    restar(s)
                    s.aj = s.tscls[2]
                }
                const m = s.mass
                const tsc = s.tscls
                const lm = s.lums
                if (m <= zpars[2]) mcx = mcgbf(lm[4], s.GB, lm[6])
                else mcx = mcheif(m, zpars[2], zpars[10])
                let tau = (s.aj - tsc[2]) / tsc[3]
                mc = mcx + (mcagbf(m) - mcx) * tau

                if (m <= zpars[2]) {
                    const lxx = lm[5]
                    const ly = lm[7]
                    const rxx = rzahbf(mt, mc, zpars[2])
                    rg = rgbf(mt, lxx)
                    let rmin = rg * zpars[13] ** (m / zpars[2])
                    const texp = Math.min(Math.max(0.4, rmin / rxx), 2.5)
                    const ry = ragbf(mt, ly, zpars[2])
                    let taul
                    if (rmin < rxx) taul = Math.log(rxx / rmin) ** (1 / 3)
                    else {
                        rmin = rxx
                        taul = 0
                    }
                    const tauh = Math.log(ry / rmin) ** (1 / 3)
                    const tau2 = taul * (tau - 1) + tauh * tau
                    r = rmin * Math.exp(Math.abs(tau2) ** 3)
                    rg = rg + tau * (ry - rg)
                    lum = lxx * (ly / lxx) ** (tau ** texp)
                } else if (m > zpars[3]) {
                    // Massive stars: a blue phase before tloop, then a red giant phase
                    let tau2 = tblf(m, zpars[2], zpars[3])
                    const tloop = tsc[2] + tau2 * tsc[3]
                    let rmin = rminf(m)
                    rg = rgbf(mt, lm[4])
                    let rxx = ragbf(mt, lm[4], zpars[2])
                    rmin = Math.min(rmin, rxx)
                    if (m <= mlp) {
                        const texp = Math.log(m / mlp) / Math.log(zpars[3] / mlp)
                        rxx = rmin * (rg / rmin) ** texp
                    } else rxx = rmin
                    const texp = Math.min(Math.max(0.4, rmin / rxx), 2.5)
                    lum = lm[4] * (lm[7] / lm[4]) ** (tau ** texp)
                    if (s.aj < tloop) {
                        const ly = lm[4] * (lm[7] / lm[4]) ** (tau2 ** texp)
                        const ry = ragbf(mt, ly, zpars[2])
                        let taul = 0
                        if (Math.abs(rmin - rxx) > tiny) taul = Math.log(rxx / rmin) ** (1 / 3)
                        let tauh = 0
                        if (ry > rmin) tauh = Math.log(ry / rmin) ** (1 / 3)
                        tau = (s.aj - tsc[2]) / (tau2 * tsc[3])
                        tau2 = taul * (tau - 1) + tauh * tau
                        r = rmin * Math.exp(Math.abs(tau2) ** 3)
                        rg = rg + tau * (ry - rg)
                    } else {
                        r = ragbf(mt, lum, zpars[2])
                        rg = r
                    }
                } else {
                    // Intermediate masses: a red giant phase before tloop, then a blue loop
                    const tau2 = 1 - tblf(m, zpars[2], zpars[3])
                    const tloop = tsc[2] + tau2 * tsc[3]
                    if (s.aj < tloop) {
                        tau = (tloop - s.aj) / (tau2 * tsc[3])
                        lum = lm[5] * (lm[4] / lm[5]) ** (tau ** 3)
                        r = rgbf(mt, lum)
                        rg = r
                    } else {
                        const lxx = lm[5]
                        const ly = lm[7]
                        const rxx = rgbf(mt, lxx)
                        let rmin = rminf(mt)
                        const texp = Math.min(Math.max(0.4, rmin / rxx), 2.5)
                        const ry = ragbf(mt, ly, zpars[2])
                        let taul
                        if (rmin < rxx) taul = Math.log(rxx / rmin) ** (1 / 3)
                        else {
                            rmin = rxx
                            taul = 0
                        }
                        const tauh = Math.log(ry / rmin) ** (1 / 3)
                        tau = (s.aj - tloop) / (tsc[3] - (tloop - tsc[2]))
                        const t2 = taul * (tau - 1) + tauh * tau
                        r = rmin * Math.exp(Math.abs(t2) ** 3)
                        rg = rxx + tau * (ry - rxx)
                        lum = lxx * (ly / lxx) ** (tau ** texp)
                    }
                }
                if (mc >= mt) {
                    // Evolved naked helium star
                    s.kw = 7
                    const xx = (s.aj - tsc[2]) / tsc[3]
                    s.mass = mt
                    restar(s)
                    s.aj = xx * s.tm
                } else s.kw = 4
            } else {
                // Asymptotic giant branch: the He core stays put until the C core catches up at Ltp
                const mcbagb = mcagbf(mass)
                mcx = mcgbtf(tbagb, GB[8], GB, tscls[7], tscls[8], tscls[9])
                let mcmax = Math.max(Math.max(MCH, 0.773 * mcbagb - 0.35), 1.05 * mcx)
                let done = false
                if (aj < tscls[13]) {
                    mcx = mcgbtf(aj, GB[8], GB, tscls[7], tscls[8], tscls[9])
                    mc = mcbagb
                    lum = lmcgbf(mcx, GB)
                    if (mt <= mc) {
                        // The envelope is gone before the core has burnt out: post-HeMS star
                        s.kw = 9
                        s.mt = mc
                        s.mass = s.mt
                        mc = mcx
                        restar(s)
                        const G = s.GB
                        if (mc <= G[7]) s.aj = s.tscls[4] - (1 / ((G[5] - 1) * G[8] * G[4])) * mc ** (1 - G[5])
                        else s.aj = s.tscls[5] - (1 / ((G[6] - 1) * G[8] * G[3])) * mc ** (1 - G[6])
                        s.aj = Math.max(s.aj, s.tm)
                        done = true
                    } else s.kw = 5
                } else {
                    s.kw = 6
                    mc = mcgbtf(aj, GB[2], GB, tscls[10], tscls[11], tscls[12])
                    lum = lmcgbf(mc, GB)
                    // Third dredge-up
                    const lambda = Math.min(0.9, 0.3 + 0.001 * mass ** 5)
                    mcx = mcgbtf(tscls[13], GB[2], GB, tscls[10], tscls[11], tscls[12])
                    const mcy = mc
                    mc = mc - lambda * (mcy - mcx)
                    mcx = mc
                    mcmax = Math.min(mt, mcmax)
                }
                if (!done) {
                    r = ragbf(mt, lum, zpars[2])
                    rg = r
                    // mcx is the C core: has it reached the total or the largest core mass?
                    if (mcmax - mcx < tiny) {
                        s.aj = 0
                        mc = mcmax
                        if (mc < MCH) {
                            s.mt = mc
                            s.kw = mcbagb < 1.6 ? 11 : 12
                            s.mass = s.mt
                        } else if (mcbagb < 1.6) {
                            // Too light to ignite carbon: nothing is left after the supernova
                            s.kw = 15
                            s.aj = 0
                            s.mt = 0
                            lum = 1e-10
                            r = 1e-10
                        } else {
                            s.mt = remnantMass(mc, s.mt)
                            mc = s.mt
                            s.kw = s.mt <= mxns ? 13 : 14
                        }
                    }
                }
            }
        }

        if (s.kw >= 7 && s.kw <= 9) {
            // Naked helium star
            rzams = rzhef(s.mt)
            rx = rzams
            if (s.aj < s.tm) {
                s.kw = 7
                const tau = s.aj / s.tm
                let am = Math.max(0, 0.85 - 0.08 * s.mass)
                lum = s.lums[1] * (1 + 0.45 * tau + am * tau ** 2)
                am = Math.max(0, 0.4 - 0.22 * Math.log10(s.mt))
                r = rx * (1 + am * (tau - tau ** 6))
                rg = rx
                mc = 0
                if (s.mt < zpars[10]) s.kw = 10
            } else {
                s.kw = 8
                const G = s.GB
                lum = lgbtf(s.aj, G[8], G, s.tscls[4], s.tscls[5], s.tscls[6])
                r = rhehgf(s.mt, lum, rx, s.lums[2])
                rg = rhegbf(lum)
                if (r >= rg) {
                    s.kw = 9
                    r = rg
                }
                mc = mcgbf(lum, G, s.lums[6])
                mtc = Math.min(s.mt, 1.45 * s.mt - 0.31)
                const mcmax = Math.min(mtc, Math.max(MCH, 0.773 * s.mass - 0.35))
                if (mcmax - mc < tiny) {
                    s.aj = 0
                    mc = mcmax
                    if (mc < MCH) {
                        if (s.mass < 1.6) {
                            s.mt = Math.max(mc, (mc + 0.31) / 1.45)
                            s.kw = 11
                        } else {
                            s.mt = mc
                            s.kw = 12
                        }
                        s.mass = s.mt
                    } else if (s.mass < 1.6) {
                        s.kw = 15
                        s.aj = 0
                        s.mt = 0
                        lum = 1e-10
                        r = 1e-10
                    } else {
                        s.mt = remnantMass(mc, s.mt)
                        mc = s.mt
                        s.kw = s.mt <= mxns ? 13 : 14
                    }
                }
            }
        }

        if (s.kw >= 10 && s.kw <= 12) {
            // White dwarf
            mc = s.mt
            if (mc >= MCH) {
                // Accretion-induced collapse or explosion
                if (s.kw === 12) {
                    s.kw = 13
                    s.aj = 0
                    s.mt = 1.3
                } else {
                    s.kw = 15
                    s.aj = 0
                    s.mt = 0
                    lum = 1e-10
                    r = 1e-10
                }
            } else {
                const xx = s.kw === 10 ? ahe : aco
                // Modified Mestel cooling
                if (s.aj < 9000) lum = (300 * s.mt * zpars[14]) / (xx * (s.aj + 0.1)) ** 1.18
                else {
                    const fac = (9000.1 * xx) ** 5.3
                    lum = (300 * fac * s.mt * zpars[14]) / (xx * (s.aj + 0.1)) ** 6.48
                }
                r = 0.0115 * Math.sqrt(Math.max(1.48204e-6, (MCH / s.mt) ** (2 / 3) - (s.mt / MCH) ** (2 / 3)))
                r = Math.min(0.1, r)
                if (s.mt < 0.0005) r = 0.09
                if (s.mt < 0.000005) r = 0.009
            }
        }
        if (s.kw === 13) {
            mc = s.mt
            if (mc > mxns) {
                s.kw = 14
                s.aj = 0
            } else {
                lum = (0.02 * s.mt ** 0.67) / Math.max(s.aj, 0.1) ** 2
                r = 1.4e-5
            }
        }
        if (s.kw === 14) {
            mc = s.mt
            lum = 1e-10
            r = 4.24e-6 * s.mt
        }

        // Core radius, and the luminosity and radius of what the core would be on its own
        const kw = s.kw
        let tau = 0
        if (kw <= 1 || kw === 7) rc = 0
        else if (kw <= 3) {
            if (s.mass > zpars[2]) {
                lx = lzhef(mc)
                rx = rzhef(mc)
                rc = rx
            } else {
                lx = (300 * mc * zpars[14]) / (ahe * 0.1) ** 1.18
                rx = 0.0115 * Math.sqrt(Math.max(1.48204e-6, (MCH / mc) ** (2 / 3) - (mc / MCH) ** (2 / 3)))
                rc = 5 * rx
            }
        } else if (kw === 4) {
            tau = (s.aj - s.tscls[2]) / s.tscls[3]
            const core = star(7, mc, mc)
            let am = Math.max(0, 0.85 - 0.08 * mc)
            lx = core.lums[1] * (1 + 0.45 * tau + am * tau ** 2)
            rx = rzhef(mc)
            am = Math.max(0, 0.4 - 0.22 * Math.log10(mc))
            rx = rx * (1 + am * (tau - tau ** 6))
            rc = rx
        } else if (kw === 5) {
            const tbagb = s.tscls[2] + s.tscls[3]
            if (s.tn > tbagb) tau = (3 * (s.aj - tbagb)) / (s.tn - tbagb)
            const core = star(9, mc, mc)
            lx = lmcgbf(mcx, core.GB)
            if (tau < 1) lx = core.lums[2] * (lx / core.lums[2]) ** tau
            rx = rzhef(mc)
            rx = Math.min(rhehgf(mc, lx, rx, core.lums[2]), rhegbf(lx))
            rc = rx
        } else if (kw <= 9) {
            lx = (300 * mc * zpars[14]) / (aco * 0.1) ** 1.18
            rx = 0.0115 * Math.sqrt(Math.max(1.48204e-6, (MCH / mc) ** (2 / 3) - (mc / MCH) ** (2 / 3)))
            rc = 5 * rx
        } else rc = r

        // A thin envelope pulls luminosity and radius towards those of the bare core
        if (kw >= 2 && kw <= 9 && kw !== 7) {
            let mew = ((s.mt - mc) / s.mt) * Math.min(5, Math.max(1.2, (lum / lum0) ** kap))
            if (kw >= 8) mew = ((mtc - mc) / mtc) * 5
            if (mew < 1) {
                let xx = lpertf(s.mt, mew)
                lum = lx * (lum / lx) ** xx
                xx = r <= rx ? 0 : rpertf(s.mt, mew, r, rx)
                r = rx * (r / rx) ** xx
            }
            rc = Math.min(rc, r)
        }

        if (s.mass > 99.99) s.mass = mass0
        if (s.mt > 99.99) s.mt = mt0
        return { r, lum, mc, rc }
    }

    /** Neutron star or black hole mass from the CO core (Belczynski et al. 2002) */
    function remnantMass(mc, mt) {
        const mcx = mc < 2.5 ? 0.161767 * mc + 1.067055 : 0.314154 * mc + 0.686088
        if (mc <= 5) return mcx
        if (mc < 7.6) return mcx + ((mc - 5) * (mt - mcx)) / 2.6
        return mt
    }

    // ---- mlwind.f: wind mass loss in M☉/yr ----

    function mlwind(kw, lum, r, mt, mc) {
        let dms = 0
        // Nieuwenhuijzen & de Jager (1990), for massive stars anywhere in the HRD
        if (lum > 4000) {
            const x = Math.min(1, (lum - 4000) / 500)
            dms = 9.6e-15 * x * r ** 0.81 * lum ** 1.24 * mt ** 0.16
            dms *= (z / 0.02) ** 0.5
        }
        if (kw >= 2 && kw <= 9) {
            // Reimers
            let dml = (neta * 4e-13 * r * lum) / mt
            // Vassiliadis & Wood (1993) for long pulsation periods on the AGB
            if (kw === 5 || kw === 6) {
                let p0 = 10 ** (-2.07 - 0.9 * Math.log10(mt) + 1.94 * Math.log10(r))
                p0 = Math.min(p0, 2000)
                let dmt = 10 ** (-11.4 + 0.0125 * (p0 - 100 * Math.max(mt - 2.5, 0)))
                dmt = Math.min(dmt, 1.36e-9 * lum)
                dml = Math.max(dml, dmt)
            }
            if (kw > 6) dms = Math.max(dml, 1e-13 * hewind * lum ** 1.5)
            else {
                dms = Math.max(dml, dms)
                const mew = ((mt - mc) / mt) * Math.min(5, Math.max(1.2, (lum / 7e4) ** -0.5))
                // Weaker Wolf-Rayet-like wind for a thin hydrogen envelope
                if (mew < 1) dms = Math.max(1e-13 * lum ** 1.5 * (1 - mew), dms)
                // LBV-like mass loss beyond the Humphreys-Davidson limit
                const x = 1e-5 * r * Math.sqrt(lum)
                if (lum > 6e5 && x > 1) dms += 0.1 * (x - 1) ** 3 * (lum / 6e5 - 1)
            }
        }
        return dms
    }

    // ---- deltat.f: the next time step and the time left in this phase ----

    function deltat(kw, age, tm, tn, tscls, dtIn) {
        const { pts1, pts2, pts3 } = opt
        let dt
        let dtr
        if (kw <= 1) {
            dt = pts1 * tm
            dtr = tm - age
        } else if (kw === 2) {
            dt = pts1 * (tscls[1] - tm)
            dtr = tscls[1] - age
        } else if (kw === 3) {
            dt = age < tscls[6] ? pts2 * (tscls[4] - age) : pts2 * (tscls[5] - age)
            dtr = Math.min(tscls[2], tn) - age
        } else if (kw === 4) {
            dt = pts2 * tscls[3]
            dtr = Math.min(tn, tscls[2] + tscls[3]) - age
        } else if (kw === 5) {
            dt = age < tscls[9] ? pts3 * (tscls[7] - age) : pts3 * (tscls[8] - age)
            dtr = Math.min(tn, tscls[13]) - age
        } else if (kw === 6) {
            dt = age < tscls[12] ? pts3 * (tscls[10] - age) : pts3 * (tscls[11] - age)
            dt = Math.min(dt, 0.005)
            dtr = tn - age
        } else if (kw === 7) {
            dt = pts1 * tm
            dtr = tm - age
        } else if (kw === 8 || kw === 9) {
            dt = age < tscls[6] ? pts2 * (tscls[4] - age) : pts2 * (tscls[5] - age)
            dtr = tn - age
        } else {
            dt = Math.min(Math.max(0.1, dtIn * 10), 500)
            dtr = dt
        }
        return { dt, dtr }
    }

    // ---- evolv1.f: one star from birth until it leaves a remnant (or until `until` Myr) ----

    function evolve(mass, until = Infinity) {
        mass = Math.min(MAX_MASS, Math.max(MIN_MASS, mass))
        const tol = 1e-10
        const tiny = 1e-14
        const eps = 1e-6
        const alpha2 = 0.09
        const s = { kw: 1, mass, mt: mass, aj: 0, tm: 0, tn: 0, tscls: null, lums: null, GB: null, mc: 0, r: 0, lum: 0, rc: 0 }
        let epoch = 0
        let tphys = 0
        let dtm = 0
        let ajhold = 0
        let rm0 = 0
        const rows = []

        for (let j = 1; j <= 100000; j++) {
            let dms = 0
            if (neta > tiny && j > 1) {
                dms = mlwind(s.kw, s.lum, s.r, s.mt, s.mc) * 1e6 * dtm
                if (s.kw < 10) {
                    const dml = s.mt - s.mc
                    if (dml < dms) {
                        dtm = (dml / dms) * dtm
                        dms = dml
                    }
                }
            }
            // At most 1% of the mass per step
            if (dms > 0.01 * s.mt) {
                dtm = (0.01 * s.mt * dtm) / dms
                dms = 0.01 * s.mt
            }
            // Lose the mass, and rejuvenate a star on the MS (or HG) to match its new mass
            if (dms > 0) {
                s.mt -= dms
                if (s.kw <= 2 || s.kw === 7) {
                    const m0 = s.mass
                    const mc1 = s.mc
                    s.mass = s.mt
                    const tmold = s.tm
                    const tbgold = s.tscls[1]
                    restar(s)
                    if (s.kw === 2) {
                        if (s.GB[9] < mc1 || m0 > zpars[3]) s.mass = m0
                        else epoch = tphys - (s.tm + ((s.tscls[1] - s.tm) * (ajhold - tmold)) / (tbgold - tmold))
                    } else epoch = tphys - (ajhold * s.tm) / tmold
                }
            }
            tphys += dtm
            s.aj = tphys - epoch
            restar(s)
            let kwold = s.kw
            Object.assign(s, hrdiag(s, s.mc))

            epoch = tphys - s.aj
            rows.push([tphys, s.kw, s.mass, s.mt, s.lum, s.r, s.mc, epoch])
            // From here on the remnant only cools, which remnantState() works out for any age
            if (s.kw >= 10 || tphys >= until) break

            rm0 = s.r
            ajhold = s.aj
            kwold = s.kw
            const step = deltat(s.kw, s.aj, s.tm, s.tn, s.tscls, dtm)
            dtm = step.dt
            const dtr = step.dtr
            const m0 = s.mass

            // Keep radius changes to 10% per step (trial calls change s, as in the Fortran)
            const trial = () => hrdiag(s, s.mc).r
            let it = 0
            let checkRadius = true
            if (dtr - dtm <= tol && s.kw <= 9) {
                s.aj = Math.max(s.aj, s.aj * (1 - eps) + dtr)
                const r1 = trial()
                const dr = r1 - rm0
                if (Math.abs(dr) > 0.1 * rm0) {
                    dtm = dtr - ajhold * eps
                    dtm = alpha2 * Math.max(r1, rm0) * (dtm / Math.abs(dr))
                } else {
                    dtm = dtr
                    checkRadius = false
                }
            }
            while (checkRadius) {
                s.aj = ajhold + dtm
                const r1 = trial()
                const dr = r1 - rm0
                it++
                if (it === 20 && s.kw === 4) break
                if (it > 30) break
                if (Math.abs(dr) <= 0.1 * rm0) break
                dtm = alpha2 * Math.max(rm0, r1) * (dtm / Math.abs(dr))
                if (it >= 20) dtm *= 0.5
            }
            // Undo a change of type during the radius check
            if (s.kw !== kwold) {
                s.kw = kwold
                s.mass = m0
                restar(s)
            }
            dtm = Math.max(dtm, 1e-7 * s.aj)
            dtm = Math.min(dtm, until - tphys)
        }
        return new Track(rows, z)
    }

    /** Luminosity and radius (solar units) of a star of `m` M☉ when it starts to burn hydrogen */
    const zams = m => {
        m = Math.min(MAX_MASS, Math.max(MIN_MASS, m))
        const lum = lzamsf(m)
        const r = rzamsf(m)
        return { lum, r, teff: temperature(lum, r) }
    }

    return { z, zpars, evolve, zams, star: (kw, mass, mt = mass) => star(kw, mass, mt) }
}

/**
 * A white dwarf, neutron star or black hole of `mass` M☉, `age` Myr after it formed: it only cools.
 * The same formulae as hrdiag (modified-Mestel cooling for white dwarfs).
 */
export function remnantState(kw, mass, age, z = SOLAR_Z, out = {}) {
    let lum = 1e-10
    let r = 1e-10
    if (kw >= 10 && kw <= 12) {
        const xx = kw === 10 ? 4 : 16
        const z04 = z ** 0.4
        lum = age < 9000
            ? (300 * mass * z04) / (xx * (age + 0.1)) ** 1.18
            : (300 * (9000.1 * xx) ** 5.3 * mass * z04) / (xx * (age + 0.1)) ** 6.48
        r = Math.min(0.1, 0.0115 * Math.sqrt(Math.max(1.48204e-6, (MCH / mass) ** (2 / 3) - (mass / MCH) ** (2 / 3))))
        if (mass < 0.0005) r = 0.09
        if (mass < 0.000005) r = 0.009
    } else if (kw === 13) {
        lum = (0.02 * mass ** 0.67) / Math.max(age, 0.1) ** 2
        r = 1.4e-5
    } else if (kw === 14) {
        r = 4.24e-6 * mass
    }
    out.kw = kw
    out.mass = kw === 15 ? 0 : mass
    out.coreMass = out.mass
    out.lum = lum
    out.r = r
    out.teff = kw === 14 || kw === 15 ? 0 : temperature(lum, r)
    return out
}

/** The heaviest white dwarf (Chandrasekhar) and neutron star, in M☉ */
export const CHANDRASEKHAR = MCH
export const MAX_NEUTRON_STAR = DEFAULTS.mxns

/**
 * The life of one star from birth to the remnant it leaves, with `at(age)` for any moment, also long
 * after it died. Times in Myr, the rest in solar units.
 */
export class Track {
    constructor(rows, z) {
        this.z = z
        const n = rows.length
        this.t = new Float64Array(n)
        this.kw = new Uint8Array(n)
        this.mass = new Float64Array(n)
        this.lum = new Float64Array(n)
        this.r = new Float64Array(n)
        this.mc = new Float64Array(n)
        this.epoch = new Float64Array(n)
        rows.forEach((row, i) => {
            this.t[i] = row[0]
            this.kw[i] = row[1]
            this.mass[i] = row[3]
            this.lum[i] = Math.max(row[4], 1e-10)
            this.r[i] = Math.max(row[5], 1e-10)
            this.mc[i] = row[6]
            this.epoch[i] = row[7]
        })
        this.initialMass = rows[0][3]
        // Phases in order: { kw, start, end }; the last one, the remnant, lasts forever
        this.phases = []
        for (let i = 0; i < n; i++) {
            const last = this.phases[this.phases.length - 1]
            if (last && last.kw === this.kw[i]) continue
            if (last) last.end = this.t[i]
            this.phases.push({ kw: this.kw[i], start: this.t[i], end: Infinity })
        }
        const final = this.phases[this.phases.length - 1]
        const dead = isRemnant(final.kw)
        /** When it dies: becomes a remnant, or blows up without one */
        this.lifetime = dead ? final.start : Infinity
        this.remnant = dead ? final.kw : null
        this.remnantMass = dead ? this.mass[n - 1] : null
        this.end = this.t[n - 1]
    }

    /** Index of the last row at or before `age` */
    index(age) {
        const t = this.t
        let hi = t.length - 1
        if (age >= t[hi]) return hi
        if (age <= t[0]) return 0
        let lo = 0
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1
            if (t[mid] <= age) lo = mid
            else hi = mid
        }
        return lo
    }

    /**
     * The star at `age` Myr: { age, kw, mass, coreMass, lum, r, teff }. Within a phase the values are
     * interpolated between the steps of the model (L and R logarithmically); a remnant cools by formula.
     */
    at(age, out = {}) {
        const i = this.index(age)
        const kw = this.kw[i]
        if (kw >= 10) {
            remnantState(kw, this.mass[i], Math.max(0, age - this.epoch[i]), this.z, out)
            out.age = age
            return out
        }
        const j = Math.min(i + 1, this.t.length - 1)
        let f = 0
        if (j > i && this.kw[j] === kw && age > this.t[i]) f = Math.min(1, (age - this.t[i]) / (this.t[j] - this.t[i]))
        out.age = age
        out.kw = kw
        out.mass = this.mass[i] + (this.mass[j] - this.mass[i]) * f
        out.coreMass = this.mc[i] + (this.mc[j] - this.mc[i]) * f
        out.lum = Math.exp(Math.log(this.lum[i]) * (1 - f) + Math.log(this.lum[j]) * f)
        out.r = Math.exp(Math.log(this.r[i]) * (1 - f) + Math.log(this.r[j]) * f)
        out.teff = temperature(out.lum, out.r)
        return out
    }

    /** The phase at `age` */
    phaseAt(age) {
        const ps = this.phases
        for (let k = ps.length - 1; k > 0; k--) if (age >= ps[k].start) return ps[k]
        return ps[0]
    }

    /**
     * The life as a bar: each phase gets a width that grows with its length, but more slowly, so that
     * the short, dramatic ones still show. The remnant gets a fixed share after the death.
     * Returns { segments: [{ kw, start, end, from, to }], toPos(age), toAge(pos) } with pos in 0..1.
     */
    lifeline() {
        if (this._lifeline) return this._lifeline
        const finite = this.phases.filter(p => Number.isFinite(p.end))
        const tail = this.phases[this.phases.length - 1]
        const parts = finite.map(p => ({ kw: p.kw, start: p.start, end: p.end }))
        if (Number.isFinite(this.lifetime)) {
            // The remnant: as long again as the life, at least 10 billion years, at most 15% of the bar
            parts.push({ kw: tail.kw, start: tail.start, end: tail.start + Math.max(10000, tail.start) })
        } else {
            parts.push({ kw: tail.kw, start: tail.start, end: Math.max(tail.start * 2, 14000) })
        }
        const raw = parts.map(p => Math.max(1e-6, p.end - p.start) ** 0.3)
        const total = raw.reduce((a, b) => a + b, 0)
        let w = raw.map(x => Math.max(0.035, x / total))
        if (Number.isFinite(this.lifetime)) w[w.length - 1] = 0.15
        const sum = w.reduce((a, b) => a + b, 0)
        w = w.map(x => x / sum)
        let pos = 0
        const segments = parts.map((p, i) => {
            const s = { ...p, from: pos, to: pos + w[i] }
            pos += w[i]
            return s
        })
        segments[segments.length - 1].to = 1
        const toPos = age => {
            if (age <= 0) return 0
            for (const s of segments) {
                if (age < s.end) return s.from + ((s.to - s.from) * (age - s.start)) / (s.end - s.start)
            }
            return 1
        }
        const toAge = pos => {
            for (const s of segments) {
                if (pos <= s.to) return s.start + ((s.end - s.start) * (pos - s.from)) / (s.to - s.from || 1)
            }
            return segments[segments.length - 1].end
        }
        return (this._lifeline = { segments, toPos, toAge })
    }
}

// A colour for each surface temperature, from deep red to blue-white: blackbody colours, a little
// more saturated than they would look, so the Sun is not plain white on screen.
const COLOR_STOPS = [
    [1500, [200, 60, 40]],
    [2500, [255, 106, 61]],
    [3000, [255, 138, 76]],
    [3500, [255, 159, 94]],
    [4000, [255, 180, 110]],
    [4500, [255, 198, 132]],
    [5000, [255, 213, 149]],
    [5500, [255, 224, 168]],
    [5800, [255, 231, 181]],
    [6500, [255, 243, 214]],
    [7500, [244, 244, 255]],
    [9000, [220, 230, 255]],
    [12000, [195, 214, 255]],
    [20000, [170, 198, 255]],
    [40000, [154, 185, 255]]
]

/** Colour (#rrggbb) of a star with surface temperature `teff` K */
export function colorOf(teff) {
    if (!(teff > 0)) return '#151018'
    const stops = COLOR_STOPS
    let rgb
    if (teff <= stops[0][0]) rgb = stops[0][1]
    else if (teff >= stops[stops.length - 1][0]) rgb = stops[stops.length - 1][1]
    else {
        let k = 1
        while (stops[k][0] < teff) k++
        const [t0, c0] = stops[k - 1]
        const [t1, c1] = stops[k]
        const f = Math.log(teff / t0) / Math.log(t1 / t0)
        rgb = c0.map((c, i) => c + (c1[i] - c) * f)
    }
    return '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
}

/** The phases of a life, merged where they look the same to a reader (the helium star types) */
export function phaseName(kw) {
    return TYPES[kw]?.name ?? 'Star'
}
