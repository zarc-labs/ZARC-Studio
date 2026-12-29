// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runCollectorCli} from '../../tools/ecu-log-collector.mjs';
export * from '../../tools/ecu-log-collector.mjs';
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)await runCollectorCli();
