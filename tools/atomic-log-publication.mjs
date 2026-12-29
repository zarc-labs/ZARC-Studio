// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {rename} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

// Windows readers can briefly hold the destination without delete sharing.
// Retry only transient sharing failures, retaining the previous complete snapshot.
export async function publishLogFile(temporary,destination,{move=rename,sleep=delay}={}){
  for(let attempt=0;;attempt++){
    try{await move(temporary,destination);return;}
    catch(error){
      if(!['EPERM','EACCES','EBUSY'].includes(error.code)||attempt>=8)throw error;
      await sleep(10*(attempt+1));
    }
  }
}
