const pack = require('bare-pack')
const traverse = require('bare-module-traverse')
const fs = require('bare-pack/fs')
const { fileURLToPath, pathToFileURL } = require('url')
const id = require('bare-bundle-id')
const preload = require('./preload')

module.exports = async function packApplication(opts = {}) {
  const {
    host,
    builtins = [],
    transforms = [],
    listPrefix = fs.listPrefix,
    resolveModule = fs.resolveModule,
    aliases
  } = opts

  const { entry, wrapper, readModule } = preload(opts.entry, opts.preload, opts.readModule)

  // An aliased module is stored by the extension it is aliased to, so the
  // file it was read from is kept for each key.
  const read = new Map()

  async function readAndRecord(url) {
    const source = await readModule(url)

    if (source !== null) read.set(traverse.alias(url, { aliases }).href, url)

    return source
  }

  const bundle = await pack(
    pathToFileURL(entry),
    {
      hosts: [host],
      linked: true,
      resolve: traverse.resolve.bare,
      // The host injects its hooks as `bare-refresh/hot`, and a packed copy
      // would shadow them.
      builtins: ['bare-refresh/hot', ...builtins],
      aliases
    },
    readAndRecord,
    listPrefix,
    resolveModule
  )

  // The host mounts the bundle on its own, so no key may climb out of its root.
  const root = pack.root(bundle.keys())

  const sources = new Map()

  for (const key of bundle.keys()) {
    const url = read.get(key) || new URL(key)

    if (url.protocol !== 'file:' || url.href === wrapper) continue

    sources.set('/' + new URL(key).pathname.slice(root.pathname.length), fileURLToPath(url))
  }

  let rooted = bundle.unmount(root)

  for (const transform of transforms) {
    rooted = await transform(rooted, { hosts: [host] })
  }

  rooted.id = id(rooted).toString('hex')

  return { bundle: rooted, files: [...sources.values()], sources, root: root.href }
}
