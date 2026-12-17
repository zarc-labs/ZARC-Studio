/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Road-surface friction vocabulary (W2-ENVIRONMENT). Extends the admitted
   STU-SIM-006 surface bands from lab/environment-models.mjs with unpaved
   surfaces for off-road and rural tracks. The additional bands are
   uncalibrated educational fixtures; no physical qualification is claimed. */
import {SURFACES} from './environment-models.mjs';

export const ROAD_SURFACES=Object.freeze({
 ...SURFACES,
 'gravel':Object.freeze({muBand:Object.freeze([0.55,0.75]),source:'w2-environment extension, uncalibrated'}),
 'dirt':Object.freeze({muBand:Object.freeze([0.4,0.6]),source:'w2-environment extension, uncalibrated'})
});
export const ROAD_SURFACE_KEYS=Object.freeze(Object.keys(ROAD_SURFACES));