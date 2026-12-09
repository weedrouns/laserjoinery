import {readFile} from 'node:fs/promises';
try {
  const token=await readFile(new URL('./.server-token',import.meta.url),'utf8');
  const response=await fetch('http://127.0.0.1:4173/__stop',{method:'POST',headers:{'x-laserjoinery-stop':token},signal:AbortSignal.timeout(2000)});
  if(!response.ok||await response.text()!=='Stopping LaserJoinery')throw Error('The server did not acknowledge this project’s stop token');
  console.log('LaserJoinery stopped.');
} catch(error) {
  if(error.code==='ENOENT'||error.cause?.code==='ECONNREFUSED')console.log('No LaserJoinery server is running.');
  else {console.error(error.message);process.exitCode=1;}
}
