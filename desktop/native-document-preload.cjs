// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Sandboxed preload, installed only in a local document-import window. */
'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame)contextBridge.exposeInMainWorld('zarcNativeDocument',Object.freeze({take:()=>ipcRenderer.invoke('zarc:native-document:take')}));
