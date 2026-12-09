import {createServer} from 'node:http';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
const files = new Map([['/','index.html'], ...['style.css','app.js','svg.js','geometry.js','project.js','calibration.js'].map(f=>['/'+f,f])]);
files.set('/LaserJoinery-Manual.pdf','LaserJoinery-Manual.pdf');
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',pdf:'application/pdf'};
const port = 4173;
const origin = 'http://127.0.0.1:'+port;
const tokenFile=new URL('./.server-token',import.meta.url);
const token=randomUUID();
const open = () => {if(process.argv.includes('--open') && process.platform==='win32') execFile('rundll32.exe',['url.dll,FileProtocolHandler',origin],{windowsHide:true});};
const server = createServer(async (request,response)=>{
  response.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  response.setHeader('X-Content-Type-Options','nosniff');
  if(request.headers.host!=='127.0.0.1:'+port) {response.writeHead(403).end();return;}
  if(request.url==='/__stop'&&request.method==='POST'&&request.headers['x-laserjoinery-stop']===token) {
    response.end('Stopping LaserJoinery');
    server.close(async ()=>{try{if((await readFile(tokenFile,'utf8'))===token)await unlink(tokenFile);}catch{}});
    return;
  }
  if(!['HEAD','GET'].includes(request.method)) {response.writeHead(403).end();return;}
  if(request.url==='/__laserjoinery') {response.end('LaserJoinery/local/1');return;}
  const file=files.get(request.url);
  if(!file){response.writeHead(404).end();return;}
  try {
    const bytes=await readFile(new URL('./dist/'+file,import.meta.url));
    response.setHeader('Content-Type',types[file.split('.').at(-1)]);
    response.end(request.method==='HEAD'?undefined:bytes);
  } catch {response.writeHead(500).end('Run Build.bat first.');}
});
server.on('error',async error=>{
  if(error.code==='EADDRINUSE') {
    try {const r=await fetch(origin+'/__laserjoinery',{signal:AbortSignal.timeout(1000)});if(await r.text()==='LaserJoinery/local/1'){open();return;}}catch{}
  }
  console.error(error.message);process.exitCode=1;
});
server.listen(port,'127.0.0.1',async ()=>{
  try{await writeFile(tokenFile,token,{mode:0o600});}
  catch(error){console.error('Cannot create the local stop token: '+error.message);server.close();process.exitCode=1;return;}
  console.log('LaserJoinery available at '+origin+' — press Ctrl+C to stop.');open();
});
