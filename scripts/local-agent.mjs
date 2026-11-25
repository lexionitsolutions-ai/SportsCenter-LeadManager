import {existsSync,readFileSync,writeFileSync,statfsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,dirname,delimiter} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const path=resolve(root,'.env.agent');
const command=process.argv[2]||'status';
function prepare(){
 if(existsSync(path)){console.log('Local configuration already exists; credentials preserved.');return;}
 const localPath=resolve(root,'.env.local');
 const local=existsSync(localPath)?parseEnv(readFileSync(localPath,'utf8')):{};
 const values={SUPABASE_URL:local.VITE_SUPABASE_URL||'',EVOLUTION_URL:'http://127.0.0.1:8080',AGENT_SEND_ENABLED:'false',AGENT_WEBHOOK_SECRET:randomBytes(32).toString('hex'),EVOLUTION_GLOBAL_API_KEY:randomBytes(32).toString('hex'),EVOLUTION_POSTGRES_PASSWORD:randomBytes(32).toString('hex')};
 const template=readFileSync(resolve(root,'.env.agent.example'),'utf8');
 writeFileSync(path,template.replace(/^([A-Z_]+)=.*$/gm,(line,key)=>Object.hasOwn(values,key)?`${key}=${values[key]}`:line),{flag:'wx',mode:0o600});
 console.log('Created .env.agent with distinct local secrets and sending disabled. No secrets are printed.');
}
function docker(args){
 const localDocker=resolve('D:/Docker/resources/bin/docker.exe');
 const executable=process.platform==='win32'&&existsSync(localDocker)?localDocker:'docker';
 const env={...process.env};
 if(executable===localDocker){
  const pathKey=Object.keys(env).find(key=>key.toLowerCase()==='path')||'PATH';
  env[pathKey]=`${dirname(localDocker)}${delimiter}${env[pathKey]||''}`;
 }
 const result=spawnSync(executable,args,{cwd:root,stdio:'inherit',windowsHide:true,env});
 if(result.error)throw Error('Docker is unavailable. Install Docker Desktop, start it, then reopen this terminal.');
 if(result.status!==0)throw Error(`Docker command failed (exit ${result.status}). Check the output above.`);
}
try{
 if(!['prepare','start','status','stop'].includes(command))throw Error('Use prepare, start, status or stop.');
 if(command==='prepare'){prepare();}
 else{
  if(command==='start'){
   prepare();
   const env=parseEnv(readFileSync(path,'utf8'));
   const storagePath=resolve(env.AGENT_DOCKER_STORAGE_PATH||root);
   if(!existsSync(storagePath))throw Error('AGENT_DOCKER_STORAGE_PATH must point to the existing Docker data location.');
   const disk=statfsSync(storagePath),freeGB=disk.bavail*disk.bsize/1024**3;
   if(freeGB<10)throw Error(`Only ${freeGB.toFixed(1)} GB free on ${storagePath}. Free about 20 GB before building Docker services (startup requires at least 10 GB).`);
   for(const key of ['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','EVOLUTION_GLOBAL_API_KEY','EVOLUTION_POSTGRES_PASSWORD','AGENT_WEBHOOK_SECRET'])if(!env[key])throw Error(`Set ${key} in the private .env.agent file first. Never paste secret keys into chat.`);
   docker(['info','--format','{{.ServerVersion}}']);
  }
  const args=['compose','--env-file','.env.agent','-f','compose.agent.yaml'];
  docker([...args,...(command==='start'?['up','-d','--build']:command==='stop'?['stop']:['ps'])]);
  if(command==='start')console.log('Services started. Open http://127.0.0.1:8080/manager/login to activate Evolution and link WhatsApp. Sending remains controlled by AGENT_SEND_ENABLED in .env.agent.');
 }
}catch(error){console.error(error.message);process.exitCode=1;}
