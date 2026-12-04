const path = require('path')
const fs = require('bare-pack/fs')
const { fileURLToPath, pathToFileURL } = require('url')

// The modules are required before the entry by a wrapper that is read from
// memory. It sits next to the entry, so that it resolves what the entry
// resolves.
module.exports = function preload(entry, modules = [], readModule = fs.readModule) {
  if (modules.length === 0) return { entry, wrapper: null, readModule }

  const wrapper = pathToFileURL(path.join(path.dirname(entry), '.preload.cjs'))

  const source = Buffer.from(
    [...modules, entry].map((specifier) => `require(${reference(specifier)})\n`).join('')
  )

  return {
    entry: fileURLToPath(wrapper),
    wrapper: wrapper.href,
    readModule(url) {
      return url.href === wrapper.href ? source : readModule(url)
    }
  }
}

// A path is written as a URL, which is the same on every platform, and anything
// else as the specifier it is.
function reference(specifier) {
  return JSON.stringify(path.isAbsolute(specifier) ? pathToFileURL(specifier).href : specifier)
}
