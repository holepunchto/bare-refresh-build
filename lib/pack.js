const pack = require('bare-pack')
const traverse = require('bare-module-traverse')
const { readModule, listPrefix, resolveModule } = require('bare-pack/fs')
const { fileURLToPath, pathToFileURL } = require('url')
const id = require('bare-bundle-id')

module.exports = async function packApplication(opts = {}) {
  const { entry, host, builtins = [], transforms = [] } = opts

  const bundle = await pack(
    pathToFileURL(entry),
    {
      hosts: [host],
      linked: true,
      resolve: traverse.resolve.bare,
      // The host injects its hooks as `bare-refresh/hot`, and a packed copy
      // would shadow them.
      builtins: ['bare-refresh/hot', ...builtins]
    },
    readModule,
    listPrefix,
    resolveModule
  )

  const files = []

  for (const key of bundle.keys()) {
    const url = new URL(key)

    if (url.protocol === 'file:') files.push(fileURLToPath(url))
  }

  // The host mounts the bundle on its own, so no key may climb out of its root.
  const root = pack.root(bundle.keys())

  let rooted = bundle.unmount(root)

  for (const transform of transforms) {
    rooted = await transform(rooted, { hosts: [host] })
  }

  rooted.id = id(rooted).toString('hex')

  return { bundle: rooted, files, root: root.href }
}
