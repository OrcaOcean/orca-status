import { readFile } from 'node:fs/promises'
import { parseMaintenance } from '../docs/lib.js'

const windows = parseMaintenance(JSON.parse(await readFile(new URL('../docs/maintenance.json', import.meta.url), 'utf8')))
for (const window of windows) {
  console.log(`${window.start.toISOString()} – ${window.end.toISOString()}: ${window.services.join(', ')}`)
}
console.log(`maintenance.json is valid (${windows.length} ${windows.length === 1 ? 'window' : 'windows'})`)
