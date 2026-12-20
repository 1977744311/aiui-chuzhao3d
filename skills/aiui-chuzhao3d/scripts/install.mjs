#!/usr/bin/env node
// Installs only this skill's local, versioned files. No downloads or app edits.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'

const args = process.argv.slice(2)
const mesh=args.length===2&&args[1]==='--mesh'
if ((!mesh && args.length!==1) || args[0].startsWith('-')) {
  console.error('Usage: node install.mjs <app/lib-directory> [--mesh]')
  process.exitCode = 2
} else {
  const target = resolve(args[0])
  const files = [
    mesh?['chuzhao-mesh.js', '../assets/chuzhao-mesh.js']:['chuzhao3d.js', '../assets/chuzhao3d.js'],
    ['chuzhao3d.LICENSE', '../assets/LICENSE'],
    ['chuzhao3d.NOTICES.txt', '../assets/THIRD_PARTY_NOTICES.txt']
  ]
  const pending = []
  for (const [name, source] of files) {
    const bytes = await readFile(new URL(source, import.meta.url))
    const path = join(target, name)
    try {
      if (!(await readFile(path)).equals(bytes)) throw new Error('Refusing to replace ' + path)
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
      pending.push({ path, bytes })
    }
  }
  await mkdir(target, { recursive: true })
  for (const { path, bytes } of pending) {
    await writeFile(path, bytes, { flag: 'wx' })
    console.log('Created', path)
  }
  if (!pending.length) console.log('Already installed')
}
