const test = require('brittle')
const fs = require('fs')
const path = require('path')
const os = require('os')
const { pathToFileURL } = require('url')
const { readModule } = require('bare-pack/fs')

const build = require('.')
const { pack } = build

const host = `${os.platform()}-${os.arch()}`

async function app(t, files) {
  const base = await t.tmp(t)

  for (const name in files) {
    const file = path.join(base, name)

    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, files[name])
  }

  return base
}

async function bundle(base) {
  const { bundle } = await pack({ entry: path.join(base, 'index.js'), host })

  return bundle
}

test('the bundle is rooted at what its keys share', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': "module.exports = require('./lib/thing')\n",
    'lib/thing.js': 'module.exports = 1\n'
  })

  const app1 = await bundle(base)

  t.alike([...app1.keys()].sort(), ['/index.js', '/lib/thing.js', '/package.json'])
  t.is(app1.main, '/index.js', 'and so is its entry')
})

test('the host is left to inject its hooks', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': "module.exports = require('bare-refresh/hot')\n"
  })

  const app1 = await bundle(base)

  t.absent(
    [...app1.keys()].some((key) => key.includes('bare-refresh')),
    'a packed copy would shadow the injected one and answer with nothing'
  )
})

test('the files that went in come back', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': "module.exports = require('./lib/thing')\n",
    'lib/thing.js': 'module.exports = 1\n'
  })

  const { files } = await pack({ entry: path.join(base, 'index.js'), host })

  t.alike(
    files.map((file) => path.relative(base, file)).sort(),
    [path.join('lib', 'thing.js'), 'index.js', 'package.json'].sort(),
    'which is what a loop watches, and is where they actually are'
  )
})

test('an entry can be read from memory', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0" }',
    'lib/thing.js': 'module.exports = 1\n'
  })

  const entry = path.join(base, 'index.js')

  const { bundle } = await pack({
    entry,
    host,
    readModule(url) {
      if (url.href === pathToFileURL(entry).href) return "module.exports = require('./lib/thing')\n"

      return readModule(url)
    }
  })

  t.alike([...bundle.keys()].sort(), ['/index.js', '/lib/thing.js', '/package.json'])
})

test('an aliased module is traced back to the file it was read from', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': "module.exports = require('./app.jsx')\n",
    'app.jsx': 'module.exports = 1\n'
  })

  const { bundle, files, sources } = await pack({
    entry: path.join(base, 'index.js'),
    host,
    aliases: { '.jsx': '.js' }
  })

  t.ok(bundle.exists('/app.js'), 'which is stored by its alias')
  t.ok(files.includes(path.join(base, 'app.jsx')), 'and watched where it is')
  t.is(sources.get('/app.js'), path.join(base, 'app.jsx'))
})

test('preloaded modules run before the entry and share its modules', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': "module.exports = require('./shared')\n",
    'first.js': "require('./shared')\n",
    'shared.js': 'module.exports = 1\n'
  })

  const entry = path.join(base, 'index.js')
  const first = path.join(base, 'first.js')

  const { bundle, files } = await pack({ entry, preload: [first], host })

  const main = bundle.read(bundle.main).toString()

  t.ok(main.indexOf('first.js') < main.indexOf('index.js'), 'in order')
  t.is([...bundle.keys()].filter((key) => key.endsWith('/shared.js')).length, 1)
  t.ok(
    files.every((file) => fs.existsSync(file)),
    'and only files that exist are watched'
  )
})

test('the bundle carries an id', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': 'module.exports = 1\n'
  })

  const app1 = await bundle(base)

  t.ok(/^[0-9a-f]{64}$/.test(app1.id))

  fs.writeFileSync(path.join(base, 'index.js'), 'module.exports = 2\n')

  const app2 = await bundle(base)

  t.not(app1.id, app2.id, 'which is how a server tells one from another')
})

test('the rooted bundle is passed through its transforms in order', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': 'module.exports = 1\n'
  })

  const contexts = []

  const append = (source) => (bundle, context) => {
    contexts.push(context)

    return bundle.write('/index.js', bundle.read('/index.js') + source)
  }

  const plain = await bundle(base)

  const { bundle: transformed } = await pack({
    entry: path.join(base, 'index.js'),
    host,
    transforms: [append('// First.\n'), append('// Second.\n')]
  })

  t.is(transformed.read('/index.js').toString(), 'module.exports = 1\n// First.\n// Second.\n')
  t.alike(contexts, [{ hosts: [host] }, { hosts: [host] }])
  t.not(transformed.id, plain.id, 'as the id is of what the host loads')
})

test('staging attaches the modules it is given to the host', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': 'module.exports = 1\n'
  })

  const staging = path.join(base, '.refresh')

  await build.stage(await bundle(base), {
    staging,
    client: 'bare-refresh-transport-tcp/connect',
    attach: ['bare-native/overlay', './local']
  })

  const entry = fs.readFileSync(path.join(staging, 'index.js'), 'utf8')

  t.ok(entry.includes('attach: [require("bare-native/overlay"), require("./local")]'))
})

test('staging writes a package that boots a host', async (t) => {
  const base = await app(t, {
    'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    'index.js': 'module.exports = 1\n'
  })

  const staging = path.join(base, '.refresh')

  await build.stage(await bundle(base), {
    staging,
    name: 'My Demo',
    client: 'bare-refresh-transport-tcp/connect',
    options: { port: 9000 }
  })

  t.alike(fs.readdirSync(staging).sort(), ['app.bin', 'index.js', 'options.json', 'package.json'])

  const entry = fs.readFileSync(path.join(staging, 'index.js'), 'utf8')

  t.ok(
    entry.includes('require("bare-refresh-transport-tcp/connect")'),
    'the transport it was given'
  )
  t.ok(entry.includes("'./app.bin'"), 'and not a bundle, whose extension would conflict')
  t.ok(entry.includes('attach: []'), 'with nothing attached unless asked')

  t.alike(JSON.parse(fs.readFileSync(path.join(staging, 'options.json'), 'utf8')), { port: 9000 })

  t.is(JSON.parse(fs.readFileSync(path.join(staging, 'package.json'), 'utf8')).name, 'my-demo-dev')
})

// The application cannot resolve anything the host needs, so they are given as
// paths and the host is booted with the bare-refresh this module depends on.
test(
  'staging boots a host that connects with the modules it is given',
  { skip: typeof Bare === 'undefined' },
  async (t) => {
    const base = await app(t, {
      'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
      'index.js': 'module.exports = 1\n'
    })

    const staging = path.join(base, '.refresh')

    await build.stage(await bundle(base), {
      staging,
      client: path.join(__dirname, 'test', 'fixtures', 'connect.js'),
      options: { port: 9000 },
      attach: [[path.join(__dirname, 'test', 'fixtures', 'attach.js'), { host: '192.168.1.2' }]]
    })

    require(path.join(staging, 'index.js'))

    while (globalThis.connected === undefined) await new Promise((resolve) => setImmediate(resolve))

    t.alike(globalThis.attached, { host: '192.168.1.2' })
    t.alike(globalThis.connected, { port: 9000 })
  }
)

test(
  'staging boots a host whose assets are files',
  { skip: typeof Bare === 'undefined' },
  async (t) => {
    const storage = require('bare-storage')

    const base = await app(t, {
      'package.json': '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
      'index.js': "module.exports = require.asset('./icon.png')\n",
      'icon.png': 'icon'
    })

    const staging = path.join(base, '.refresh')
    const identifier = 'to.holepunch.bare-refresh-build.test.' + os.pid()

    t.teardown(() => fs.rmSync(path.join(storage.ephemeral(), identifier), { recursive: true }))

    await build.stage(await bundle(base), {
      staging,
      identifier,
      client: path.join(__dirname, 'test', 'fixtures', 'connect.js')
    })

    const graph = await require(path.join(staging, 'index.js')).start()

    t.is(fs.readFileSync(graph.exports, 'utf8'), 'icon')
  }
)

test('a dependency reached through a symlink is packed from where it is', async (t) => {
  const root = await t.tmp(t)

  const base = path.join(root, 'app')
  const modules = path.join(root, 'store', 'node_modules')

  const files = {
    [path.join(base, 'package.json')]: '{ "name": "app", "version": "1.0.0", "main": "index.js" }',
    [path.join(base, 'index.js')]: "module.exports = require('dep')\n",
    [path.join(modules, 'dep', 'package.json')]: '{ "name": "dep", "version": "1.0.0" }',
    [path.join(modules, 'dep', 'index.js')]: "module.exports = require('inner')\n",
    [path.join(modules, 'inner', 'package.json')]: '{ "name": "inner", "version": "1.0.0" }',
    [path.join(modules, 'inner', 'index.js')]: 'module.exports = 1\n'
  }

  for (const file in files) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, files[file])
  }

  // As a package manager links a dependency whose own dependencies are next to
  // it rather than inside of it.
  fs.mkdirSync(path.join(base, 'node_modules'))
  fs.symlinkSync(path.join(modules, 'dep'), path.join(base, 'node_modules', 'dep'), 'junction')

  const { files: packed } = await pack({ entry: path.join(base, 'index.js'), host })

  t.ok(packed.includes(fs.realpathSync(path.join(modules, 'inner', 'index.js'))))
})
