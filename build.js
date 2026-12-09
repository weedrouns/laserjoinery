import { mkdir, copyFile } from 'node:fs/promises';
await mkdir(new URL('./dist/', import.meta.url), {recursive:true});
for (const file of ['index.html','style.css','app.js','svg.js','geometry.js','project.js','calibration.js']) {
  await copyFile(new URL('./'+file, import.meta.url), new URL('./dist/'+file, import.meta.url));
}
await copyFile(new URL('./output/pdf/LaserJoinery-Manual.pdf',import.meta.url),new URL('./dist/LaserJoinery-Manual.pdf',import.meta.url));
console.log('Production build available in dist.');
