// Serve the entire playable board with the document. No additional script
// or stylesheet requests need to finish before a solo reload accepts input.
import {build,transform} from 'esbuild'
import {cp,readFile,writeFile} from 'node:fs/promises'

const [html,styles,app]=await Promise.all([
  readFile('docs/index.html','utf8'),
  readFile('docs/style.css','utf8').then(css=>transform(css,{loader:'css',minify:true})),
  build({entryPoints:['docs/app.js'],bundle:true,minify:true,write:false})
])
const page=html.replace(/<link rel="modulepreload".*\n/g,'')
  .replace(/<link rel="stylesheet".*?>/,()=>`<style>${styles.code}</style>`)
  .replace(/<script type="module".*?><\/script>/,()=>`<script>${app.outputFiles[0].text}</script>`)
await cp('docs','dist',{recursive:true})
await writeFile('dist/index.html',page)
const worker=await readFile('scripts/solo-worker.js','utf8')
await writeFile('dist/solo-worker.js',`const page=${JSON.stringify(page)}\n${worker}`)
