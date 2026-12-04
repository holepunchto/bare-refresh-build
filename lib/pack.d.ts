import Bundle from 'bare-bundle'
import build = require('bare-build')

/**
 * Pack the application at `entry` for `host`. `bare-refresh` is always packed as a builtin, along
 * with any `builtins`, as the host provides it. The bundle is rooted at the directory its files
 * share, passed through `transforms` in order as `bare-build` does, and has an id. Modules are read
 * with `readModule`, `listPrefix`, `resolveModule` and `aliases` when given, as `bare-build` reads
 * them.
 */
declare function pack(opts: {
  entry: string
  /**
   * Modules to run before `entry`, in order, as specifiers resolved from the directory of `entry` or
   * as absolute paths. They are packed into the application, so they share its modules.
   */
  preload?: string[]
  host: string
  builtins?: string[]
  transforms?: build.Transform[]
  /** Read the source of the module at `url`, or `null` if there is none. Defaults to the file. */
  readModule?: build.BuildOptions['readModule']
  /** List the files under the prefix `url`. Defaults to listing the directory. */
  listPrefix?: build.BuildOptions['listPrefix']
  /** Resolve the module at `url`. Defaults to its real path, following symbolic links. */
  resolveModule?: build.BuildOptions['resolveModule']
  /** Extensions to type and store modules by in place of their own, as `bare-build` takes them. */
  aliases?: build.BuildOptions['aliases']
}): Promise<{
  /** The application. */
  bundle: Bundle
  /** The paths of the files that were packed, which is what to watch for changes. */
  files: string[]
  /**
   * The path each key of the bundle was read from, as packed and before `transforms`. A key and its
   * path differ in extension when the module was aliased.
   */
  sources: Map<string, string>
  /** The URL of the directory the bundle is rooted at. */
  root: string
}>

export = pack
