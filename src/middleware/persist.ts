/**
 * persist 中间件 - 状态持久化
 *
 * 功能说明：
 * persist 中间件允许将 zustand store 的状态持久化到存储介质（如 localStorage、sessionStorage、
 * AsyncStorage 等），并在页面刷新或应用重启后自动恢复状态。
 *
 * 主要特性：
 * 1. 自动持久化 - 状态变更时自动保存到存储
 * 2. 自动恢复 - 应用启动时自动从存储恢复状态
 * 3. 版本管理 - 支持状态版本号和迁移函数，便于处理状态结构变更
 * 4. 部分持久化 - 可以选择只持久化部分状态
 * 5. 自定义存储 - 支持自定义存储后端（同步或异步）
 * 6. 水合控制 - 支持手动控制水合时机（适用于 SSR 场景）
 *
 * 基本使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { persist } from 'zustand/middleware'
 *
 * const useStore = create(
 *   persist(
 *     (set) => ({
 *       count: 0,
 *       increment: () => set((state) => ({ count: state.count + 1 })),
 *     }),
 *     {
 *       name: 'my-store', // 存储的键名（必填）
 *     }
 *   )
 * )
 * ```
 *
 * 高级配置示例：
 * ```typescript
 * const useStore = create(
 *   persist(
 *     (set) => ({
 *       count: 0,
 *       user: { name: '', token: '' },
 *     }),
 *     {
 *       name: 'my-store',
 *       // 只持久化部分状态
 *       partialize: (state) => ({ count: state.count }),
 *       // 版本号，用于迁移
 *       version: 1,
 *       // 状态迁移函数
 *       migrate: (persistedState, version) => {
 *         if (version === 0) {
 *           // 从 v0 迁移到 v1
 *           return { ...persistedState, newField: 'default' }
 *         }
 *         return persistedState
 *       },
 *       // 自定义存储
 *       storage: createJSONStorage(() => sessionStorage),
 *       // 水合回调
 *       onRehydrateStorage: (state) => {
 *         console.log('开始水合')
 *         return (state, error) => {
 *           if (error) {
 *             console.log('水合失败', error)
 *           } else {
 *             console.log('水合完成')
 *           }
 *         }
 *       },
 *     }
 *   )
 * )
 *
 * // 手动水合（SSR 场景）
 * useStore.persist.rehydrate()
 *
 * // 检查水合状态
 * useStore.persist.hasHydrated()
 *
 * // 监听水合事件
 * useStore.persist.onFinishHydration((state) => {
 *   console.log('水合完成', state)
 * })
 * ```
 */

import type {
  StateCreator,
  StoreApi,
  StoreMutatorIdentifier,
} from '../vanilla.ts'

/**
 * StateStorage 接口
 * 定义基础存储接口，兼容 Web Storage API（localStorage、sessionStorage）
 * 也兼容 React Native 的 AsyncStorage 等异步存储
 *
 * @template R - 存储操作的返回类型（同步存储为 void，异步存储为 Promise）
 *
 * @method getItem - 获取存储的值
 * @method setItem - 设置存储的值
 * @method removeItem - 删除存储的值
 */
export interface StateStorage<R = unknown> {
  getItem: (name: string) => string | null | Promise<string | null>
  setItem: (name: string, value: string) => R
  removeItem: (name: string) => R
}

/**
 * StorageValue 类型
 * 定义存储中保存的数据结构
 *
 * @template S - 状态类型
 *
 * @property state - 持久化的状态数据
 * @property version - 状态版本号（可选），用于状态迁移
 */
export type StorageValue<S> = {
  state: S
  version?: number
}

/**
 * PersistStorage 接口
 * 定义持久化存储接口，这是对 StateStorage 的封装，
 * 直接操作 StorageValue 对象而非字符串
 *
 * @template S - 状态类型
 * @template R - 存储操作的返回类型
 */
export interface PersistStorage<S, R = unknown> {
  getItem: (
    name: string,
  ) => StorageValue<S> | null | Promise<StorageValue<S> | null>
  setItem: (name: string, value: StorageValue<S>) => R
  removeItem: (name: string) => R
}

/**
 * JsonStorageOptions 类型
 * JSON 序列化/反序列化选项
 *
 * @property reviver - JSON.parse 的 reviver 函数，用于自定义反序列化
 * @property replacer - JSON.stringify 的 replacer 函数，用于自定义序列化
 */
type JsonStorageOptions = {
  reviver?: (key: string, value: unknown) => unknown
  replacer?: (key: string, value: unknown) => unknown
}

/**
 * createJSONStorage 工厂函数
 * 创建一个使用 JSON 序列化的持久化存储适配器
 *
 * 这个函数将 StateStorage（如 localStorage）包装成 PersistStorage，
 * 自动处理 JSON 的序列化和反序列化
 *
 * @param getStorage - 返回基础存储对象的函数（延迟求值以避免 SSR 问题）
 * @param options - JSON 序列化选项
 * @returns PersistStorage 实例，如果存储不可用则返回 undefined
 *
 * 使用示例：
 * ```typescript
 * // 使用 localStorage（默认）
 * storage: createJSONStorage(() => localStorage)
 *
 * // 使用 sessionStorage
 * storage: createJSONStorage(() => sessionStorage)
 *
 * // 使用自定义 reviver 处理 Date 对象
 * storage: createJSONStorage(() => localStorage, {
 *   reviver: (key, value) => {
 *     if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
 *       return new Date(value)
 *     }
 *     return value
 *   }
 * })
 * ```
 */
export function createJSONStorage<S, R = unknown>(
  getStorage: () => StateStorage<R>,
  options?: JsonStorageOptions,
): PersistStorage<S, unknown> | undefined {
  let storage: StateStorage<R> | undefined
  try {
    storage = getStorage()
  } catch {
    // 防止存储未定义时的错误（例如服务端渲染时）
    return
  }
  const persistStorage: PersistStorage<S, R> = {
    // 获取并解析存储的值
    getItem: (name) => {
      const parse = (str: string | null) => {
        if (str === null) {
          return null
        }
        return JSON.parse(str, options?.reviver) as StorageValue<S>
      }
      const str = storage.getItem(name) ?? null
      // 支持同步和异步存储
      if (str instanceof Promise) {
        return str.then(parse)
      }
      return parse(str)
    },
    // 序列化并存储值
    setItem: (name, newValue) =>
      storage.setItem(name, JSON.stringify(newValue, options?.replacer)),
    // 删除存储的值
    removeItem: (name) => storage.removeItem(name),
  }
  return persistStorage
}

/**
 * PersistOptions 配置接口
 * persist 中间件的所有配置选项
 *
 * @template S - 完整状态类型
 * @template PersistedState - 持久化状态类型（可能是 S 的子集）
 * @template PersistReturn - 持久化操作返回类型
 */
export interface PersistOptions<
  S,
  PersistedState = S,
  PersistReturn = unknown,
> {
  /**
   * 存储的键名（必须唯一）
   * 这是存储介质中保存数据所使用的 key
   */
  name: string

  /**
   * 自定义持久化存储
   *
   * 可以结合 createJSONStorage 来创建支持 JSON 序列化的存储
   *
   * @default createJSONStorage(() => window.localStorage)
   */
  storage?: PersistStorage<PersistedState, PersistReturn> | undefined

  /**
   * 状态过滤函数
   * 用于选择需要持久化的状态字段，返回一个状态子集
   *
   * @param state - 完整状态
   * @returns 需要持久化的状态部分
   *
   * 示例：
   * ```typescript
   * partialize: (state) => ({
   *   // 只持久化 user 和 settings，不持久化敏感的 token
   *   user: state.user,
   *   settings: state.settings,
   * })
   * ```
   */
  partialize?: (state: S) => PersistedState

  /**
   * 水合回调函数
   * 返回另一个（可选的）函数
   * 主函数在状态水合开始前调用
   * 返回的函数在水合完成后或发生错误时调用
   *
   * 示例：
   * ```typescript
   * onRehydrateStorage: (state) => {
   *   console.log('水合开始...')
   *   return (state, error) => {
   *     if (error) {
   *       console.error('水合失败:', error)
   *     } else {
   *       console.log('水合成功')
   *     }
   *   }
   * }
   * ```
   */
  onRehydrateStorage?: (
    state: S,
  ) => ((state?: S, error?: unknown) => void) | void

  /**
   * 状态版本号
   * 如果存储的状态版本与此处指定的版本不匹配，则不使用存储的状态
   * 这在对 store 进行破坏性更改时很有用
   */
  version?: number

  /**
   * 状态迁移函数
   * 当存储的状态版本与指定版本不匹配时调用此函数
   *
   * @param persistedState - 存储中的旧状态
   * @param version - 存储中状态的版本号
   * @returns 迁移后的新状态
   *
   * 示例：
   * ```typescript
   * migrate: (persistedState, version) => {
   *   if (version === 0) {
   *     // v0 -> v1: 添加新字段
   *     persistedState.newField = 'default'
   *   }
   *   if (version < 2) {
   *     // v1 -> v2: 重命名字段
   *     persistedState.renamed = persistedState.oldName
   *     delete persistedState.oldName
   *   }
   *   return persistedState
   * }
   * ```
   */
  migrate?: (
    persistedState: unknown,
    version: number,
  ) => PersistedState | Promise<PersistedState>

  /**
   * 自定义合并函数
   * 用于在水合时将存储的状态与当前状态合并
   * 默认执行浅合并
   *
   * @param persistedState - 从存储恢复的状态
   * @param currentState - 当前状态
   * @returns 合并后的状态
   *
   * 示例（深合并）：
   * ```typescript
   * merge: (persistedState, currentState) => {
   *   return deepMerge(currentState, persistedState)
   * }
   * ```
   */
  merge?: (persistedState: unknown, currentState: S) => S

  /**
   * 是否跳过初始水合
   * 设为 true 将阻止中间件在初始化时自动触发水合
   * 允许你在应用渲染生命周期的特定时机手动调用 rehydrate()
   *
   * 这在 SSR 应用中特别有用，可以避免水合不匹配
   *
   * @default false
   */
  skipHydration?: boolean
}

/**
 * PersistListener 类型
 * 持久化事件监听器函数类型
 */
type PersistListener<S> = (state: S) => void

/**
 * StorePersist 类型
 * 定义添加 persist 功能后 store 的额外 API
 *
 * persist 对象包含以下方法：
 * - setOptions: 动态更新配置选项
 * - clearStorage: 清除存储中的数据
 * - rehydrate: 手动触发水合
 * - hasHydrated: 检查是否已完成水合
 * - onHydrate: 监听水合开始事件
 * - onFinishHydration: 监听水合完成事件
 * - getOptions: 获取当前配置选项
 */
type StorePersist<S, Ps, Pr> = S extends {
  getState: () => infer T
  setState: {
    // 捕获 setState 的两个重载签名
    (...args: infer Sa1): infer Sr1
    (...args: infer Sa2): infer Sr2
  }
}
  ? {
      setState(...args: Sa1): Sr1 | Pr
      setState(...args: Sa2): Sr2 | Pr
      persist: {
        /** 动态更新持久化配置 */
        setOptions: (options: Partial<PersistOptions<T, Ps, Pr>>) => void
        /** 清除存储中的数据 */
        clearStorage: () => void
        /** 手动触发水合，从存储恢复状态 */
        rehydrate: () => Promise<void> | void
        /** 检查水合是否已完成 */
        hasHydrated: () => boolean
        /** 监听水合开始事件，返回取消监听的函数 */
        onHydrate: (fn: PersistListener<T>) => () => void
        /** 监听水合完成事件，返回取消监听的函数 */
        onFinishHydration: (fn: PersistListener<T>) => () => void
        /** 获取当前配置选项 */
        getOptions: () => Partial<PersistOptions<T, Ps, Pr>>
      }
    }
  : never

/**
 * Thenable 类型
 * 类 Promise 接口，用于统一处理同步和异步操作
 */
type Thenable<Value> = {
  then<V>(
    onFulfilled: (value: Value) => V | Promise<V> | Thenable<V>,
  ): Thenable<V>
  catch<V>(
    onRejected: (reason: Error) => V | Promise<V> | Thenable<V>,
  ): Thenable<V>
}

/**
 * toThenable 工具函数
 * 将可能同步或异步的函数统一包装为 Thenable 接口
 * 这样可以用链式调用来处理同步存储（如 localStorage）和异步存储（如 AsyncStorage）
 *
 * @param fn - 要包装的函数
 * @returns 返回 Thenable 对象的函数
 */
const toThenable =
  <Result, Input>(
    fn: (input: Input) => Result | Promise<Result> | Thenable<Result>,
  ) =>
  (input: Input): Thenable<Result> => {
    try {
      const result = fn(input)
      // 如果结果是 Promise，直接返回
      if (result instanceof Promise) {
        return result as Thenable<Result>
      }
      // 否则包装成 Thenable
      return {
        then(onFulfilled) {
          return toThenable(onFulfilled)(result as Result)
        },
        catch(_onRejected) {
          return this as Thenable<any>
        },
      }
    } catch (e: any) {
      // 错误情况
      return {
        then(_onFulfilled) {
          return this as Thenable<any>
        },
        catch(onRejected) {
          return toThenable(onRejected)(e)
        },
      }
    }
  }

/**
 * persist 中间件的核心实现
 *
 * 工作流程：
 * 1. 初始化时设置默认配置（localStorage、浅合并等）
 * 2. 拦截 setState，在每次状态变更后自动保存到存储
 * 3. 执行水合流程：从存储读取 -> 版本检查 -> 迁移 -> 合并状态
 * 4. 提供 persist API 供外部控制水合过程
 */
const persistImpl: PersistImpl = (config, baseOptions) => (set, get, api) => {
  type S = ReturnType<typeof config>

  // 合并默认配置和用户配置
  let options = {
    // 默认使用 localStorage
    storage: createJSONStorage<S, void>(() => window.localStorage),
    // 默认持久化整个状态
    partialize: (state: S) => state,
    // 默认版本号
    version: 0,
    // 默认浅合并策略
    merge: (persistedState: unknown, currentState: S) => ({
      ...currentState,
      ...(persistedState as object),
    }),
    ...baseOptions,
  }

  // 水合状态标记
  let hasHydrated = false
  // 水合版本计数器，用于防止并发水合时的竞态条件
  // 当多个 rehydrate() 调用同时发生时，确保只有最新的一个生效
  let hydrationVersion = 0
  // 水合开始监听器集合
  const hydrationListeners = new Set<PersistListener<S>>()
  // 水合完成监听器集合
  const finishHydrationListeners = new Set<PersistListener<S>>()
  // 当前使用的存储实例
  let storage = options.storage

  // 如果存储不可用，返回带警告的降级 store
  if (!storage) {
    return config(
      (...args) => {
        console.warn(
          `[zustand persist middleware] Unable to update item '${options.name}', the given storage is currently unavailable.`,
        )
        set(...(args as Parameters<typeof set>))
      },
      get,
      api,
    )
  }

  /**
   * 将当前状态保存到存储
   */
  const setItem = () => {
    // 使用 partialize 提取需要持久化的状态
    const state = options.partialize({ ...get() })
    return (storage as PersistStorage<S, unknown>).setItem(options.name, {
      state,
      version: options.version,
    })
  }

  // 保存原始的 setState
  const savedSetState = api.setState

  // 拦截 setState，在每次状态变更后自动持久化
  api.setState = (state, replace) => {
    savedSetState(state, replace as any)
    return setItem()
  }

  // 创建初始状态
  const configResult = config(
    (...args) => {
      set(...(args as Parameters<typeof set>))
      return setItem()
    },
    get,
    api,
  )

  // 设置 getInitialState 方法
  api.getInitialState = () => configResult

  // 用于解决同步存储状态未正确存储的问题的变通方案
  // set(state) 的值稍后会被 create() 用初始状态覆盖
  // 为了避免这种情况，我们将 localStorage 的状态合并到初始状态中
  let stateFromStorage: S | undefined

  /**
   * 水合函数
   * 从存储中恢复状态并与当前状态合并
   */
  const hydrate = () => {
    if (!storage) return

    // 在首次调用 'hydrate' 时，状态可能尚未定义（同步和异步情况都是如此）
    // 将 'configResult' 作为 'get()' 的备用值传递，
    // 以便监听器和 'onRehydrateStorage' 能够获得最新可用的状态

    // 递增版本号以使任何正在进行的水合无效
    const currentVersion = ++hydrationVersion
    hasHydrated = false
    // 触发水合开始监听器
    hydrationListeners.forEach((cb) => cb(get() ?? configResult))

    // 获取水合后回调
    const postRehydrationCallback =
      options.onRehydrateStorage?.(get() ?? configResult) || undefined

    // 使用 bind 避免 "TypeError: Illegal invocation" 错误
    return toThenable(storage.getItem.bind(storage))(options.name)
      .then((deserializedStorageValue) => {
        if (deserializedStorageValue) {
          // 版本检查
          if (
            typeof deserializedStorageValue.version === 'number' &&
            deserializedStorageValue.version !== options.version
          ) {
            // 版本不匹配，尝试迁移
            if (options.migrate) {
              const migration = options.migrate(
                deserializedStorageValue.state,
                deserializedStorageValue.version,
              )
              // 支持异步迁移
              if (migration instanceof Promise) {
                return migration.then((result) => [true, result] as const)
              }
              return [true, migration] as const
            }
            console.error(
              `State loaded from storage couldn't be migrated since no migrate function was provided`,
            )
          } else {
            // 版本匹配，直接使用存储的状态
            return [false, deserializedStorageValue.state] as const
          }
        }
        return [false, undefined] as const
      })
      .then((migrationResult) => {
        // 如果有更新的水合已开始，中止当前水合
        if (currentVersion !== hydrationVersion) {
          return
        }
        const [migrated, migratedState] = migrationResult
        // 合并存储状态和当前状态
        stateFromStorage = options.merge(
          migratedState as S,
          get() ?? configResult,
        )

        // 设置合并后的状态
        set(stateFromStorage as S, true)
        // 如果发生了迁移，保存迁移后的状态
        if (migrated) {
          return setItem()
        }
      })
      .then(() => {
        // 如果有更新的水合已开始，中止当前水合
        if (currentVersion !== hydrationVersion) {
          return
        }
        // 执行水合后回调
        postRehydrationCallback?.(get(), undefined)

        // 'postRehydrationCallback' 可能更新了状态
        // 为了确保在下面返回 'stateFromStorage' 时不会被覆盖（仅同步情况），
        // 更新 'stateFromStorage' 指向最新状态
        // 在异步情况下，此回调后不再使用 'stateFromStorage'，所以更新无害
        stateFromStorage = get()
        hasHydrated = true
        // 触发水合完成监听器
        finishHydrationListeners.forEach((cb) => cb(stateFromStorage as S))
      })
      .catch((e: Error) => {
        // 如果有更新的水合已开始，中止当前水合
        if (currentVersion !== hydrationVersion) {
          return
        }
        // 发生错误，调用回调并传递错误
        postRehydrationCallback?.(undefined, e)
      })
  }

  // 添加 persist API 到 store
  ;(api as StoreApi<S> & StorePersist<StoreApi<S>, S, unknown>).persist = {
    /**
     * 动态更新配置选项
     */
    setOptions: (newOptions) => {
      options = {
        ...options,
        ...newOptions,
      }

      if (newOptions.storage) {
        storage = newOptions.storage
      }
    },
    /**
     * 清除存储中的数据
     */
    clearStorage: () => {
      storage?.removeItem(options.name)
    },
    /**
     * 获取当前配置
     */
    getOptions: () => options,
    /**
     * 手动触发水合
     */
    rehydrate: () => hydrate() as Promise<void>,
    /**
     * 检查水合是否已完成
     */
    hasHydrated: () => hasHydrated,
    /**
     * 监听水合开始事件
     */
    onHydrate: (cb) => {
      hydrationListeners.add(cb)

      return () => {
        hydrationListeners.delete(cb)
      }
    },
    /**
     * 监听水合完成事件
     */
    onFinishHydration: (cb) => {
      finishHydrationListeners.add(cb)

      return () => {
        finishHydrationListeners.delete(cb)
      }
    },
  }

  // 除非配置了跳过水合，否则自动执行水合
  if (!options.skipHydration) {
    hydrate()
  }

  // 返回从存储恢复的状态，如果没有则返回初始状态
  return stateFromStorage || configResult
}

/**
 * Persist 类型
 * persist 中间件的公开类型签名
 */
type Persist = <
  T,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
  U = T,
>(
  initializer: StateCreator<T, [...Mps, ['zustand/persist', unknown]], Mcs>,
  options: PersistOptions<T, U>,
) => StateCreator<T, Mps, [['zustand/persist', U], ...Mcs]>

/**
 * 声明模块扩展
 * 向 vanilla store 的 StoreMutators 接口添加 persist 中间件的类型定义
 */
declare module '../vanilla' {
  interface StoreMutators<S, A> {
    'zustand/persist': WithPersist<S, A>
  }
}

/**
 * Write 类型工具
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * WithPersist 类型
 * 表示添加了 persist 功能后的 store 类型
 */
type WithPersist<S, A> = Write<S, StorePersist<S, A, unknown>>

/**
 * PersistImpl 类型
 * persist 中间件的内部实现类型
 */
type PersistImpl = <T>(
  storeInitializer: StateCreator<T, [], []>,
  options: PersistOptions<T, T>,
) => StateCreator<T, [], []>

/**
 * persist 中间件导出
 * 通过类型断言将内部实现转换为公开的类型签名
 */
export const persist = persistImpl as unknown as Persist
