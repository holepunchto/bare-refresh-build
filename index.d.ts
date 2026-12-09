import Bundle from 'bare-bundle'
import pack from './lib/pack'

interface StageOptions {
  /** The directory to write the package to. */
  staging: string
  /** The name of the application. Defaults to `app`. */
  name?: string
  /**
   * The identifier of the application, which its assets are written under in its cache, so that
   * they are files as in a build. Defaults to the name of the staged package.
   */
  identifier?: string
  /**
   * The transport function to connect with, as a specifier resolved from the application or as an
   * absolute path, such as `client` of `bare-refresh-transport-tcp`.
   */
  client: string
  /** The options passed to the transport function. Defaults to `{}`. */
  options?: unknown
  /**
   * The modules to attach to the host, such as `bare-native/overlay`. Each exports a function that is
   * called with the host before it starts. An entry is a specifier or an absolute path, or one of
   * those and options to pass as the second argument, which must survive `JSON.stringify()`.
   * Defaults to `[]`.
   */
  attach?: (string | [specifier: string, options: unknown])[]
}

interface BuildOptions extends Omit<StageOptions, 'staging'> {
  /** The directory of the application, which its dependencies are resolved from. */
  base: string
  /**
   * The entry of the application, as given to `pack()`. The addons it reaches are linked into the
   * app, as the host only reaches its own. Without it, an addon only the application needs fails to
   * load.
   */
  entry?: string
  /** The modules to run before `entry`, as given to `pack()`, whose addons are linked as well. */
  preload?: string[]
  /** Defaults to `<base>/.refresh`. */
  staging?: string
  /** The output directory. Defaults to `<base>/build/dev`. */
  out?: string
  /** The host to build for, such as `darwin-arm64`. */
  host: string
  name: string
  identifier: string
  /** The runtime to build the app with, as a specifier or as the module it names. */
  runtime: string | object
  /**
   * More options for `bare-build`, such as signing options. Those set above take precedence, and
   * the format is always `app`.
   * Defaults to `{}`.
   */
  build?: Record<string, unknown>
}

/**
 * Stage a package whose entry boots a `bare-refresh` host for `bundle`, then build it into an app
 * with `bare-build`. Resolves with the path of the app.
 */
declare function build(bundle: Bundle, opts: BuildOptions): Promise<string>

declare namespace build {
  /**
   * Write a package to `staging` whose entry boots a `bare-refresh` host for `bundle` and connects
   * it to a server. Resolves with `staging`.
   */
  export function stage(bundle: Bundle, opts: StageOptions): Promise<string>

  export { type BuildOptions, type StageOptions, pack }
}

export = build
