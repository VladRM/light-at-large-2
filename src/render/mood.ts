/** One mood per chamber. Continuous values glide; `mirror`, `fig` and `pole` change while the sky is dipped. */
export interface Mood {
  left: number[]; right: number[];   // nebula
  irisL: number[]; irisR: number[];  // pupil and rosette
  neb: number; stars: number; trails: number; dust: number; iris: number; sets: number;
  mirror: number;
  fig: number[];   // figure in the sand: angular order, radial frequency, second order, second frequency
  pole: number[];  // pole of the star trails
}
export const MOODS: Mood[] = [
  { left: [0.010, 0.120, 0.080], right: [0.010, 0.040, 0.090], irisL: [0.16, 1.0, 0.62], irisR: [0.10, 0.60, 0.75],
    neb: 0.20, stars: 0.45, trails: 0.10, dust: 0.34, iris: 0.45, sets: 2, mirror: 1, fig: [2, 1.15, 0, 1.7], pole: [6, 11] },
  { left: [0.008, 0.165, 0.112], right: [0.022, 0.050, 0.190], irisL: [0.12, 1.0, 0.66], irisR: [0.16, 0.42, 1.0],
    neb: 0.52, stars: 0.7, trails: 0.35, dust: 0.54, iris: 0.65, sets: 3, mirror: 1, fig: [4, 1.35, 2, 0.9], pole: [-7, 10] },
  { left: [0.006, 0.170, 0.150], right: [0.038, 0.046, 0.260], irisL: [0.08, 0.92, 0.82], irisR: [0.32, 0.34, 1.0],
    neb: 0.66, stars: 0.85, trails: 0.6, dust: 0.58, iris: 0.8, sets: 4, mirror: -1, fig: [6, 1.5, 3, 1.05], pole: [9, -9] },
  { left: [0.006, 0.150, 0.170], right: [0.110, 0.036, 0.230], irisL: [0.08, 0.84, 0.96], irisR: [0.85, 0.24, 0.72],
    neb: 0.76, stars: 0.9, trails: 0.7, dust: 0.59, iris: 0.85, sets: 4, mirror: 1, fig: [5, 1.4, 10, 0.8], pole: [-9, -8] },
  { left: [0.120, 0.034, 0.215], right: [0.240, 0.030, 0.100], irisL: [0.55, 0.26, 1.0], irisR: [1.0, 0.26, 0.42],
    neb: 0.6, stars: 0.8, trails: 0.9, dust: 0.59, iris: 0.95, sets: 4, mirror: -1, fig: [5, 1.4, 10, 0.8], pole: [9, 8] },
  { left: [0.006, 0.205, 0.145], right: [0.070, 0.040, 0.330], irisL: [0.10, 1.0, 0.70], irisR: [0.50, 0.30, 1.0],
    neb: 0.8, stars: 1, trails: 1, dust: 0.72, iris: 1, sets: 5, mirror: 1, fig: [8, 1.6, 4, 1.2], pole: [8, 9] },
];
