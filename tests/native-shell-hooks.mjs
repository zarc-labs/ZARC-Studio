/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Loader-thread companion of native-shell-harness.mjs for Node releases without
   module.registerHooks. The resolver is pure (it never reads per-case state), so it is safe
   to run on the hooks thread; the emitted data: modules execute on the main thread. */
export {nsResolve as resolve} from './native-shell-harness.mjs';
