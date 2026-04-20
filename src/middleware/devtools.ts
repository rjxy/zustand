/**
 * devtools 中间件 - Redux DevTools 集成
 *
 * 功能说明：
 * devtools 中间件允许 zustand store 与 Redux DevTools 浏览器扩展进行集成，
 * 提供强大的状态调试功能，包括时间旅行调试、状态快照、action 追踪等。
 *
 * 主要特性：
 * 1. 状态变更追踪 - 记录每次 setState 调用及其 action 名称
 * 2. 时间旅行调试 - 可以在历史状态之间跳转
 * 3. 状态导入/导出 - 支持保存和恢复状态快照
 * 4. 多 store 支持 - 可以在同一个 DevTools 连接中管理多个 store
 *
 * 使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { devtools } from 'zustand/middleware'
 *
 * const useStore = create(
 *   devtools(
 *     (set) => ({
 *       count: 0,
 *       // 第三个参数可以命名这个 action
 *       increment: () => set(
 *         (state) => ({ count: state.count + 1 }),
 *         false,
 *         'increment'
 *       ),
 *     }),
 *     {
 *       name: 'MyStore', // DevTools 中显示的名称
 *       enabled: true,   // 是否启用（默认在生产环境禁用）
 *     }
 *   )
 * )
 * ```
 *
 * 清理资源：
 * ```typescript
 * // 当不再需要 devtools 连接时，调用 cleanup 释放资源
 * useStore.getState().devtools.cleanup()
 * ```
 */

import type {} from '@redux-devtools/extension'

import type {
  StateCreator,
  StoreApi,
  StoreMutatorIdentifier,
} from '../vanilla.ts'

/**
 * Config 类型
 * 从 Redux DevTools Extension 的 connect 方法参数中提取配置类型
 * 用于保持与 Redux DevTools 配置选项的兼容性
 */
type Config = Parameters<
  (Window extends { __REDUX_DEVTOOLS_EXTENSION__?: infer T }
    ? T
    : { connect: (param: any) => unknown })['connect']
>[0]

/**
 * 声明模块扩展
 * 向 vanilla store 的 StoreMutators 接口添加 devtools 中间件的类型定义
 * 这允许 TypeScript 正确推断使用 devtools 中间件后的 store 类型
 */
declare module '../vanilla' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface StoreMutators<S, A> {
    'zustand/devtools': WithDevtools<S>
  }
}

/**
 * Message 类型
 * DevTools 发送给 store 的消息格式
 * FIXME: https://github.com/reduxjs/redux-devtools/issues/1097
 *
 * @property type - 消息类型，如 'ACTION', 'DISPATCH' 等
 * @property payload - 消息负载数据
 * @property state - 序列化后的状态字符串
 */
type Message = {
  type: string
  payload?: any
  state?: any
}

/**
 * WithDispatch 类型
 * 用于检测 store 是否具有 dispatch 功能（通常与 redux 中间件配合使用）
 */
type WithDispatch = {
  dispatch: (...args: unknown[]) => void
  dispatchFromDevtools: unknown
}

/**
 * 检查 API 是否支持从 DevTools 分发 action
 * 这用于与 redux 中间件集成，允许从 DevTools 触发 action
 *
 * @param api - Store API 对象
 * @returns 如果 API 支持从 DevTools 分发则返回 true
 */
const shouldDispatchFromDevtools = (api: unknown): api is WithDispatch =>
  !!(api as WithDispatch).dispatchFromDevtools &&
  typeof (api as WithDispatch).dispatch === 'function'

/**
 * Cast 类型工具
 * 条件类型转换，如果 T 是 U 的子类型则返回 T，否则返回 U
 */
type Cast<T, U> = T extends U ? T : U

/**
 * Write 类型工具
 * 将 T 中与 U 重叠的属性移除，然后与 U 合并
 * 用于在保留原有类型的基础上添加或覆盖特定属性
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * TakeTwo 类型工具
 * 从元组类型中提取前两个元素
 * 用于处理 setState 的重载参数，因为 devtools 需要在原有参数后添加 action 参数
 */
type TakeTwo<T> = T extends { length: 0 }
  ? [undefined, undefined]
  : T extends { length: 1 }
    ? [...args0: Cast<T, unknown[]>, arg1: undefined]
    : T extends { length: 0 | 1 }
      ? [...args0: Cast<T, unknown[]>, arg1: undefined]
      : T extends { length: 2 }
        ? T
        : T extends { length: 1 | 2 }
          ? T
          : T extends { length: 0 | 1 | 2 }
            ? T
            : T extends [infer A0, infer A1, ...unknown[]]
              ? [A0, A1]
              : T extends [infer A0, (infer A1)?, ...unknown[]]
                ? [A0, A1?]
                : T extends [(infer A0)?, (infer A1)?, ...unknown[]]
                  ? [A0?, A1?]
                  : never

/**
 * WithDevtools 类型
 * 表示添加了 devtools 功能后的 store 类型
 */
type WithDevtools<S> = Write<S, StoreDevtools<S>>

/**
 * Action 类型
 * DevTools 中 action 的格式，可以是简单的字符串或包含 type 字段的对象
 */
type Action =
  | string
  | {
      type: string
      [x: string | number | symbol]: unknown
    }

/**
 * StoreDevtools 类型
 * 定义 devtools 增强后 store 的额外功能
 * - setState 方法增加了第三个可选参数 action，用于在 DevTools 中标识这次状态变更
 * - devtools.cleanup() 用于清理 DevTools 连接资源
 */
type StoreDevtools<S> = S extends {
  setState: {
    // 捕获 setState 的两个重载签名
    (...args: infer Sa1): infer Sr1
    (...args: infer Sa2): infer Sr2
  }
}
  ? {
      setState(...args: [...args: TakeTwo<Sa1>, action?: Action]): Sr1
      setState(...args: [...args: TakeTwo<Sa2>, action?: Action]): Sr2
      devtools: {
        cleanup: () => void
      }
    }
  : never

/**
 * DevtoolsOptions 配置选项接口
 *
 * @property name - 在 DevTools 中显示的 store 名称
 * @property enabled - 是否启用 DevTools 连接（默认：非生产环境启用）
 * @property anonymousActionType - 当未提供 action 名称时使用的默认名称
 * @property store - 多 store 场景下的 store 标识符，用于在同一连接中区分不同 store
 */
export interface DevtoolsOptions extends Config {
  name?: string
  enabled?: boolean
  anonymousActionType?: string
  store?: string
}

/**
 * Devtools 类型
 * devtools 中间件的公开类型签名
 */
type Devtools = <
  T,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
  U = T,
>(
  initializer: StateCreator<T, [...Mps, ['zustand/devtools', never]], Mcs, U>,
  devtoolsOptions?: DevtoolsOptions,
) => StateCreator<T, Mps, [['zustand/devtools', never], ...Mcs]>

/**
 * DevtoolsImpl 类型
 * devtools 中间件的内部实现类型（简化版，用于实际实现）
 */
type DevtoolsImpl = <T>(
  storeInitializer: StateCreator<T, [], []>,
  devtoolsOptions?: DevtoolsOptions,
) => StateCreator<T, [], []>

/**
 * NamedSet 类型
 * 带有 action 命名功能的 setState 类型
 * 导出供其他中间件使用（如 redux 中间件）
 */
export type NamedSet<T> = WithDevtools<StoreApi<T>>['setState']

/**
 * Connection 类型
 * Redux DevTools Extension 连接实例的类型
 */
type Connection = ReturnType<
  NonNullable<Window['__REDUX_DEVTOOLS_EXTENSION__']>['connect']
>

/**
 * 连接相关类型定义
 */
type ConnectionName = string | undefined
type StoreName = string
type StoreInformation = StoreApi<unknown>

/**
 * ConnectionInformation 类型
 * 存储单个 DevTools 连接及其关联的所有 store 信息
 */
type ConnectionInformation = {
  connection: Connection
  stores: Record<StoreName, StoreInformation>
}

/**
 * trackedConnections
 * 全局 Map，用于追踪所有已建立的 DevTools 连接
 * 这允许多个 store 共享同一个 DevTools 连接
 * Key 是连接名称，Value 是连接信息（包括连接实例和关联的 stores）
 */
const trackedConnections: Map<ConnectionName, ConnectionInformation> = new Map()

/**
 * 获取指定连接下所有被追踪 store 的当前状态
 * 用于在 DevTools 中显示多 store 的聚合状态视图
 *
 * @param name - 连接名称
 * @returns 包含所有 store 状态的对象，key 是 store 名称，value 是状态
 */
const getTrackedConnectionState = (
  name: string | undefined,
): Record<string, any> => {
  const api = trackedConnections.get(name)
  if (!api) return {}
  return Object.fromEntries(
    Object.entries(api.stores).map(([key, api]) => [key, api.getState()]),
  )
}

/**
 * 提取或创建 DevTools 连接信息
 * 处理两种场景：
 * 1. untracked（未追踪）: 独立连接，不与其他 store 共享
 * 2. tracked（已追踪）: 共享连接，多个 store 在同一个 DevTools 面板中显示
 *
 * @param store - store 标识符，如果为 undefined 则创建独立连接
 * @param extensionConnector - Redux DevTools Extension 连接器
 * @param options - DevTools 配置选项
 * @returns 连接信息对象
 */
const extractConnectionInformation = (
  store: string | undefined,
  extensionConnector: NonNullable<
    (typeof window)['__REDUX_DEVTOOLS_EXTENSION__']
  >,
  options: Omit<DevtoolsOptions, 'enabled' | 'anonymousActionType' | 'store'>,
) => {
  // 如果没有指定 store 名称，创建独立的未追踪连接
  if (store === undefined) {
    return {
      type: 'untracked' as const,
      connection: extensionConnector.connect(options),
    }
  }
  // 检查是否已存在同名连接
  const existingConnection = trackedConnections.get(options.name)
  if (existingConnection) {
    return { type: 'tracked' as const, store, ...existingConnection }
  }
  // 创建新的追踪连接
  const newConnection: ConnectionInformation = {
    connection: extensionConnector.connect(options),
    stores: {},
  }
  trackedConnections.set(options.name, newConnection)
  return { type: 'tracked' as const, store, ...newConnection }
}

/**
 * 从追踪连接中移除指定的 store
 * 当 store 被销毁或 devtools.cleanup() 被调用时使用
 *
 * @param name - 连接名称
 * @param store - 要移除的 store 名称
 */
const removeStoreFromTrackedConnections = (
  name: string | undefined,
  store: string | undefined,
) => {
  if (store === undefined) return
  const connectionInfo = trackedConnections.get(name)
  if (!connectionInfo) return
  delete connectionInfo.stores[store]
  // 如果连接下没有其他 store，则删除整个连接
  if (Object.keys(connectionInfo.stores).length === 0) {
    trackedConnections.delete(name)
  }
}

/**
 * 从调用栈中查找调用者函数名
 * 用于在未提供 action 名称时自动推断
 * 通过解析 Error 的 stack trace 来找到调用 api.setState 的函数名
 *
 * @param stack - Error.stack 字符串
 * @returns 调用者函数名，如果无法确定则返回 undefined
 */
const findCallerName = (stack: string | undefined) => {
  if (!stack) return undefined
  const traceLines = stack.split('\n')
  // 找到 api.setState 调用所在的行
  const apiSetStateLineIndex = traceLines.findIndex((traceLine) =>
    traceLine.includes('api.setState'),
  )
  if (apiSetStateLineIndex < 0) return undefined
  // 获取调用 setState 的那一行（下一行）
  const callerLine = traceLines[apiSetStateLineIndex + 1]?.trim() || ''
  // 从行中提取函数名
  return /.+ (.+) .+/.exec(callerLine)?.[1]
}

/**
 * devtools 中间件的核心实现
 *
 * 工作流程：
 * 1. 检测 Redux DevTools Extension 是否可用
 * 2. 建立与 DevTools 的连接
 * 3. 拦截 setState 调用，将状态变更发送到 DevTools
 * 4. 监听 DevTools 的消息，支持时间旅行等操作
 */
const devtoolsImpl: DevtoolsImpl =
  (fn, devtoolsOptions = {}) =>
  (set, get, api) => {
    const { enabled, anonymousActionType, store, ...options } = devtoolsOptions

    type S = ReturnType<typeof fn> & {
      [store: string]: ReturnType<typeof fn>
    }
    type PartialState = Partial<S> | ((s: S) => Partial<S>)

    // 尝试获取 Redux DevTools Extension
    // 仅在非生产环境或明确启用时才连接
    let extensionConnector:
      | (typeof window)['__REDUX_DEVTOOLS_EXTENSION__']
      | false
    try {
      extensionConnector =
        (enabled ?? import.meta.env?.MODE !== 'production') &&
        window.__REDUX_DEVTOOLS_EXTENSION__
    } catch {
      // 忽略错误（如 window 不存在的情况）
    }

    // 如果 DevTools 不可用，直接返回原始 store
    if (!extensionConnector) {
      return fn(set, get, api)
    }

    // 提取或创建 DevTools 连接
    const { connection, ...connectionInformation } =
      extractConnectionInformation(store, extensionConnector, options)

    // isRecording 控制是否记录状态变更到 DevTools
    // 在从 DevTools 恢复状态时会暂时禁用，避免循环记录
    let isRecording = true

    // 拦截 setState 方法，添加 DevTools 记录功能
    api.setState = ((state, replace, nameOrAction: Action) => {
      // 执行原始的 setState
      const r = set(state, replace as any)
      // 如果当前未在记录模式，直接返回
      if (!isRecording) return r

      // 处理 action 名称
      const action: { type: string } =
        nameOrAction === undefined
          ? {
              // 如果未提供名称，尝试自动推断或使用默认值
              type:
                anonymousActionType ||
                findCallerName(new Error().stack) ||
                'anonymous',
            }
          : typeof nameOrAction === 'string'
            ? { type: nameOrAction }
            : nameOrAction

      // 发送状态变更到 DevTools
      if (store === undefined) {
        // 独立模式：直接发送当前 store 的状态
        connection?.send(action, get())
        return r
      }
      // 追踪模式：发送所有关联 store 的聚合状态
      connection?.send(
        {
          ...action,
          type: `${store}/${action.type}`,
        },
        {
          ...getTrackedConnectionState(options.name),
          [store]: api.getState(),
        },
      )
      return r
    }) as NamedSet<S>

    // 添加 devtools 对象到 store API，提供 cleanup 方法
    ;(api as StoreApi<S> & StoreDevtools<S>).devtools = {
      cleanup: () => {
        // 取消订阅 DevTools 消息
        if (
          connection &&
          typeof (connection as any).unsubscribe === 'function'
        ) {
          ;(connection as any).unsubscribe()
        }
        // 从追踪连接中移除当前 store
        removeStoreFromTrackedConnections(options.name, store)
      },
    }

    /**
     * 从 DevTools 设置状态的内部方法
     * 在设置时临时禁用记录，避免将 DevTools 的操作再次发送回 DevTools
     */
    const setStateFromDevtools: StoreApi<S>['setState'] = (...a) => {
      const originalIsRecording = isRecording
      isRecording = false
      set(...(a as Parameters<typeof set>))
      isRecording = originalIsRecording
    }

    // 初始化 store 状态
    const initialState = fn(api.setState, get, api)

    // 根据连接类型初始化 DevTools
    if (connectionInformation.type === 'untracked') {
      // 独立模式：直接初始化
      connection?.init(initialState)
    } else {
      // 追踪模式：注册 store 并初始化聚合状态
      connectionInformation.stores[connectionInformation.store] = api
      connection?.init(
        Object.fromEntries(
          Object.entries(connectionInformation.stores).map(([key, store]) => [
            key,
            key === connectionInformation.store
              ? initialState
              : store.getState(),
          ]),
        ),
      )
    }

    // 如果 store 支持 dispatch（使用了 redux 中间件）
    // 添加对保留 action 类型的警告
    if (shouldDispatchFromDevtools(api)) {
      let didWarnAboutReservedActionType = false
      const originalDispatch = api.dispatch
      api.dispatch = (...args: any[]) => {
        if (
          import.meta.env?.MODE !== 'production' &&
          args[0].type === '__setState' &&
          !didWarnAboutReservedActionType
        ) {
          console.warn(
            '[zustand devtools middleware] "__setState" action type is reserved ' +
              'to set state from the devtools. Avoid using it.',
          )
          didWarnAboutReservedActionType = true
        }
        originalDispatch(...args)
      }
    }

    // 订阅 DevTools 的消息，处理各种调试操作
    ;(
      connection as unknown as {
        // FIXME https://github.com/reduxjs/redux-devtools/issues/1097
        subscribe: (
          listener: (message: Message) => void,
        ) => (() => void) | undefined
      }
    ).subscribe((message) => {
      switch (message.type) {
        // ACTION: 从 DevTools 调度自定义 action
        case 'ACTION':
          if (typeof message.payload !== 'string') {
            console.error(
              '[zustand devtools middleware] Unsupported action format',
            )
            return
          }
          return parseJsonThen<{ type: unknown; state?: PartialState }>(
            message.payload,
            (action) => {
              // __setState 是保留的 action 类型，用于从 DevTools 直接设置状态
              if (action.type === '__setState') {
                if (store === undefined) {
                  setStateFromDevtools(action.state as PartialState)
                  return
                }
                // 追踪模式下，state 应该只包含当前 store 的状态
                if (Object.keys(action.state as S).length !== 1) {
                  console.error(
                    `
                    [zustand devtools middleware] Unsupported __setState action format.
                    When using 'store' option in devtools(), the 'state' should have only one key, which is a value of 'store' that was passed in devtools(),
                    and value of this only key should be a state object. Example: { "type": "__setState", "state": { "abc123Store": { "foo": "bar" } } }
                    `,
                  )
                }
                const stateFromDevtools = (action.state as S)[store]
                if (
                  stateFromDevtools === undefined ||
                  stateFromDevtools === null
                ) {
                  return
                }
                // 只在状态实际变化时才更新
                if (
                  JSON.stringify(api.getState()) !==
                  JSON.stringify(stateFromDevtools)
                ) {
                  setStateFromDevtools(stateFromDevtools)
                }
                return
              }

              // 如果 store 支持 dispatch，将 action 分发给 reducer
              if (shouldDispatchFromDevtools(api)) {
                api.dispatch(action)
              }
            },
          )

        // DISPATCH: DevTools 内置操作（重置、提交、回滚、跳转等）
        case 'DISPATCH':
          switch (message.payload.type) {
            // RESET: 重置到初始状态
            case 'RESET':
              setStateFromDevtools(initialState as S)
              if (store === undefined) {
                return connection?.init(api.getState())
              }
              return connection?.init(getTrackedConnectionState(options.name))

            // COMMIT: 将当前状态设为新的初始状态
            case 'COMMIT':
              if (store === undefined) {
                connection?.init(api.getState())
                return
              }
              return connection?.init(getTrackedConnectionState(options.name))

            // ROLLBACK: 回滚到之前的状态
            case 'ROLLBACK':
              return parseJsonThen<S>(message.state, (state) => {
                if (store === undefined) {
                  setStateFromDevtools(state)
                  connection?.init(api.getState())
                  return
                }
                setStateFromDevtools(state[store] as S)
                connection?.init(getTrackedConnectionState(options.name))
              })

            // JUMP_TO_STATE / JUMP_TO_ACTION: 时间旅行，跳转到特定状态
            case 'JUMP_TO_STATE':
            case 'JUMP_TO_ACTION':
              return parseJsonThen<S>(message.state, (state) => {
                if (store === undefined) {
                  setStateFromDevtools(state)
                  return
                }
                // 只在状态实际变化时才更新
                if (
                  JSON.stringify(api.getState()) !==
                  JSON.stringify(state[store])
                ) {
                  setStateFromDevtools(state[store] as S)
                }
              })

            // IMPORT_STATE: 导入外部状态快照
            case 'IMPORT_STATE': {
              const { nextLiftedState } = message.payload
              const lastComputedState =
                nextLiftedState.computedStates.slice(-1)[0]?.state
              if (!lastComputedState) return
              if (store === undefined) {
                setStateFromDevtools(lastComputedState)
              } else {
                setStateFromDevtools(lastComputedState[store])
              }
              connection?.send(
                null as any, // FIXME no-any
                nextLiftedState,
              )
              return
            }

            // PAUSE_RECORDING: 切换记录状态
            case 'PAUSE_RECORDING':
              return (isRecording = !isRecording)
          }
          return
      }
    })

    return initialState
  }

/**
 * devtools 中间件导出
 * 通过类型断言将内部实现转换为公开的类型签名
 */
export const devtools = devtoolsImpl as unknown as Devtools

/**
 * JSON 解析辅助函数
 * 安全地解析 JSON 字符串，并在成功时调用回调函数
 *
 * @param stringified - 要解析的 JSON 字符串
 * @param fn - 解析成功后执行的回调函数
 */
const parseJsonThen = <T>(stringified: string, fn: (parsed: T) => void) => {
  let parsed: T | undefined
  try {
    parsed = JSON.parse(stringified)
  } catch (e) {
    console.error(
      '[zustand devtools middleware] Could not parse the received json',
      e,
    )
  }
  if (parsed !== undefined) fn(parsed as T)
}
