const { Duplex } = require('bare-stream')

module.exports = function connect(options) {
  globalThis.connected = options

  return new Duplex()
}
