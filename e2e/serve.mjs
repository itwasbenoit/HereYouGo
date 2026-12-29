// Serves dist/ the way Cloudflare Pages does: the headers of EVERY matching rule in dist/_headers are added up.
//   node e2e/serve.mjs [port]      (default 4173)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const root = path.resolve(process.cwd(), 'dist')
const rules = []
for (const block of fs.readFileSync(path.join(root, '_headers'), 'utf8').split(/\n(?=\S)/)) {
  const [pat, ...lines] = block.split('\n').filter(Boolean)
  rules.push({ re: new RegExp('^' + pat.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), h: lines.map((l) => l.trim().split(/:\s(.*)/s).slice(0, 2)) })
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain' }
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let file = path.join(root, p)
  if (!file.startsWith(root)) { res.writeHead(403); return res.end() }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html')
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not found') }
  const headers = { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }
  for (const r of rules) if (r.re.test(p)) for (const [k, v] of r.h) headers[k] = headers[k] ? `${headers[k]}, ${v}` : v
  res.writeHead(200, headers)
  fs.createReadStream(file).pipe(res)
}).listen(+(process.argv[2] ?? 4173), () => console.log('serving dist on', process.argv[2] ?? 4173))
