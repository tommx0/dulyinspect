// Globals that npm packages expect from Node; the Edge Runtime only provides them to packages it loads from npm itself
export const { Buffer } = process.getBuiltinModule('node:buffer')
export const { setTimeout, clearTimeout, setInterval, clearInterval, setImmediate, clearImmediate } = process.getBuiltinModule('node:timers')
