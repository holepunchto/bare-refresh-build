const fs = require('fs/promises')
const path = require('path')
const { pathToFileURL } = require('url')
const build = require('bare-build')
const preload = require('./lib/preload')

module.exports = exports = async function (bundle, opts = {}) {
  const {
    base,
    entry = null,
    staging = path.join(base, '.refresh'),
    out = path.join(base, 'build', 'dev'),
    host,
    name,
    identifier,
    runtime,
    client,
    options = {},
    attach = [],
    build: more = {}
  } = opts

  const linked = entry === null ? null : preload(entry, opts.preload, more.readModule)

  await stage(bundle, { staging, name, identifier, client, options, attach })

  // Built from the base of the application, as the staged entry has no
  // `node_modules` of its own.
  let app = null

  for await (const resource of build(path.join(staging, 'index.js'), {
    ...more,
    ...(linked === null ? {} : { readModule: linked.readModule }),
    base,
    hosts: [host],
    out,
    name,
    identifier,
    runtime,
    // The application is staged as bytes, so nothing the host reaches leads
    // to the addons it needs.
    link: linked === null ? [] : [linked.entry],
    // A development build is always an app that can be installed and launched.
    format: 'app'
  })) {
    if (resource.type === 'app') app = resource.path
  }

  return app
}

exports.stage = stage

exports.pack = require('./lib/pack')

async function stage(bundle, opts = {}) {
  const { staging, name = 'app', client, options = {}, attach = [] } = opts

  const pkg = slug(name) + '-dev'
  const { identifier = pkg } = opts

  await fs.mkdir(staging, { recursive: true })

  await fs.writeFile(
    path.join(staging, 'package.json'),
    JSON.stringify(
      {
        name: pkg,
        version: '1.0.0',
        private: true,
        type: 'commonjs',
        main: 'index.js'
      },
      null,
      2
    )
  )

  // The bundle is not called `app.bundle`, as a packer types a file by its
  // extension and the `binary` type would then conflict.
  await fs.writeFile(path.join(staging, 'index.js'), entry(client, attach, identifier))
  await fs.writeFile(path.join(staging, 'app.bin'), bundle.toBuffer())
  await fs.writeFile(path.join(staging, 'options.json'), JSON.stringify(options))

  return staging
}

// The assets of the application are written to its cache, where every
// platform lets it write, so that they are files as in a build.
function entry(client, attach, identifier) {
  return `\
const boot = require(${reference(require.resolve('bare-refresh/boot'))})
const connect = require(${reference(client)})
const path = require(${reference(require.resolve('bare-path'))})
const storage = require(${reference(require.resolve('bare-storage'))})

module.exports = boot(require('./app.bin', { with: { type: 'binary' } }), {
  connect,
  options: require('./options.json'),
  protocol: module.protocol,
  assets: path.join(storage.ephemeral(), ${JSON.stringify(identifier)}, 'refresh-assets'),
  attach: [${attach.map(attachment).join(', ')}]
})
`
}

function attachment(entry) {
  if (typeof entry === 'string') return `require(${reference(entry)})`

  const [specifier, options] = entry

  return `(refresh) => require(${reference(specifier)})(refresh, ${JSON.stringify(options)})`
}

// A path is written as a URL, which is the same on every platform, and anything
// else as the specifier it is.
function reference(specifier) {
  return JSON.stringify(path.isAbsolute(specifier) ? pathToFileURL(specifier).href : specifier)
}

function slug(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}
