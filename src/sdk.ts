// SPDX-License-Identifier: MPL-2.0
import { createSdkLoader } from './loader.js';
/** Load the same upstream module used by the managed client. Does not start the core. */
export const loadSdk = createSdkLoader();

export type { Sdk } from './types.js';
