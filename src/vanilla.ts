/**
 * Zustand 核心 vanilla 模块
 *
 * 这是 Zustand 状态管理库的核心实现，提供了一个与框架无关的状态存储实现。
 * "vanilla" 意味着这个模块不依赖任何 UI 框架（如 React），可以在任何 JavaScript 环境中使用。
 *
 * 主要功能：
 * 1. 创建状态存储（Store）
 * 2. 状态的读取和更新
 * 3. 状态变化的订阅机制
 * 4. 支持中间件扩展（通过 Mutators 机制）
 */

/**
 * 内部使用的 setState 类型定义
 *
 * 这个类型使用了 TypeScript 的一个技巧：通过 { _(...): ... }['_'] 的形式
 * 来实现函数重载的类型定义。这样可以在一个类型中定义多个函数签名。
 *
 * @template T - 状态类型
 *
 * 支持两种调用方式：
 * 1. 部分更新：传入部分状态或更新函数，replace 为 false 或省略
 * 2. 完全替换：传入完整状态或更新函数，replace 为 true
 */
type SetStateInternal<T> = {
  // 部分更新模式：合并新状态到现有状态
  _(
    partial: T | Partial<T> | { _(state: T): T | Partial<T> }['_'],
    replace?: false,
  ): void
  // 完全替换模式：用新状态完全替换现有状态
  _(state: T | { _(state: T): T }['_'], replace: true): void
}['_']

/**
 * Store API 接口定义
 *
 * 这是 Zustand store 的核心接口，定义了所有与状态交互的方法。
 * 任何 Zustand store 都必须实现这个接口。
 *
 * @template T - 状态类型
 */
export interface StoreApi<T> {
  /**
   * 更新状态的方法
   * @param partial - 新的部分状态、完整状态或返回新状态的函数
   * @param replace - 如果为 true，则完全替换状态；否则进行浅合并
   */
  setState: SetStateInternal<T>

  /**
   * 获取当前状态的方法
   * @returns 当前的状态对象
   */
  getState: () => T

  /**
   * 获取初始状态的方法
   * @returns 状态的初始值
   */
  getInitialState: () => T

  /**
   * 订阅状态变化的方法
   * @param listener - 状态变化时的回调函数，接收新状态和旧状态作为参数
   * @returns 取消订阅的函数
   */
  subscribe: (listener: (state: T, prevState: T) => void) => () => void
}

/**
 * 从 Store 类型中提取状态类型的工具类型
 *
 * 用于从一个具有 getState 方法的对象中推断出状态类型。
 *
 * @template S - Store 类型
 *
 * @example
 * type MyState = ExtractState<typeof myStore> // 推断出 store 的状态类型
 */
export type ExtractState<S> = S extends { getState: () => infer T } ? T : never

/**
 * 安全获取对象属性的工具类型
 *
 * 如果 K 是 T 的键，则返回 T[K]；否则返回默认值 F。
 *
 * @template T - 对象类型
 * @template K - 键名
 * @template F - 默认值类型（当键不存在时返回）
 */
type Get<T, K, F> = K extends keyof T ? T[K] : F

/**
 * Mutate 类型 - 中间件应用的核心类型
 *
 * 这个类型递归地将中间件（Mutators）应用到 Store 上。
 * 中间件可以修改 Store 的类型，添加新的方法或属性。
 *
 * 工作原理：
 * 1. 如果 Ms（中间件数组）长度不确定（number extends Ms['length']），返回原始 S
 * 2. 如果 Ms 为空数组，返回原始 S
 * 3. 否则，取出第一个中间件 [Mi, Ma] 应用到 S 上，然后递归处理剩余中间件
 *
 * @template S - Store 类型
 * @template Ms - 中间件数组类型，每个元素是 [中间件标识符, 中间件参数] 的元组
 */
export type Mutate<S, Ms> = number extends Ms['length' & keyof Ms]
  ? S
  : Ms extends []
    ? S
    : Ms extends [[infer Mi, infer Ma], ...infer Mrs]
      ? Mutate<StoreMutators<S, Ma>[Mi & StoreMutatorIdentifier], Mrs>
      : never

/**
 * StateCreator 类型 - 状态创建函数的类型定义
 *
 * 这是用户定义状态的函数类型。用户通过这个函数来定义 store 的初始状态和操作。
 *
 * @template T - 状态类型
 * @template Mis - 输入中间件数组（已经应用的中间件）
 * @template Mos - 输出中间件数组（将要应用的中间件）
 * @template U - 返回类型（默认为 T）
 *
 * @example
 * const createState: StateCreator<MyState> = (set, get, api) => ({
 *   count: 0,
 *   increment: () => set((state) => ({ count: state.count + 1 })),
 * })
 */
export type StateCreator<
  T,
  Mis extends [StoreMutatorIdentifier, unknown][] = [],
  Mos extends [StoreMutatorIdentifier, unknown][] = [],
  U = T,
> = ((
  setState: Get<Mutate<StoreApi<T>, Mis>, 'setState', never>,
  getState: Get<Mutate<StoreApi<T>, Mis>, 'getState', never>,
  store: Mutate<StoreApi<T>, Mis>,
) => U) & { $$storeMutators?: Mos }

/**
 * StoreMutators 接口 - 中间件注册表
 *
 * 这是一个可扩展的接口，用于注册中间件类型。
 * 中间件（如 persist、devtools 等）通过声明合并来扩展这个接口。
 *
 * @template S - Store 类型
 * @template A - 中间件参数类型
 *
 * @example
 * // 中间件通过以下方式注册自己
 * declare module 'zustand/vanilla' {
 *   interface StoreMutators<S, A> {
 *     'my-middleware': MyMiddlewareStore<S, A>
 *   }
 * }
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-empty-object-type
export interface StoreMutators<S, A> {}

/**
 * 中间件标识符类型
 * 从 StoreMutators 接口的键中提取所有可用的中间件标识符
 */
export type StoreMutatorIdentifier = keyof StoreMutators<unknown, unknown>

/**
 * CreateStore 类型 - createStore 函数的类型定义
 *
 * 支持两种调用方式：
 * 1. 直接调用：createStore((set, get, api) => initialState)
 * 2. 柯里化调用：createStore<MyState>()((set, get, api) => initialState)
 *
 * 柯里化形式允许在不提供初始化函数的情况下先指定类型参数。
 */
type CreateStore = {
  // 直接调用形式
  <T, Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ): Mutate<StoreApi<T>, Mos>

  // 柯里化调用形式（用于类型推断）
  <T>(): <Mos extends [StoreMutatorIdentifier, unknown][] = []>(
    initializer: StateCreator<T, [], Mos>,
  ) => Mutate<StoreApi<T>, Mos>
}

/**
 * CreateStoreImpl 类型 - createStore 实现函数的内部类型
 */
type CreateStoreImpl = <
  T,
  Mos extends [StoreMutatorIdentifier, unknown][] = [],
>(
  initializer: StateCreator<T, [], Mos>,
) => Mutate<StoreApi<T>, Mos>

/**
 * createStoreImpl - Store 创建的核心实现
 *
 * 这个函数是 Zustand 的核心，它创建了一个完整的状态管理 store。
 *
 * 实现原理：
 * 1. 使用闭包存储状态和监听器
 * 2. setState 支持函数式更新和对象合并
 * 3. 使用 Object.is 进行浅比较，避免不必要的更新
 * 4. 使用 Set 存储监听器，保证唯一性和高效的增删
 *
 * @param createState - 状态创建函数
 * @returns Store API 对象
 */
const createStoreImpl: CreateStoreImpl = (createState) => {
  // 推断状态类型
  type TState = ReturnType<typeof createState>
  // 定义监听器类型
  type Listener = (state: TState, prevState: TState) => void

  // 当前状态（闭包中的私有变量）
  let state: TState

  // 监听器集合（使用 Set 保证唯一性）
  const listeners: Set<Listener> = new Set()

  /**
   * setState 实现 - 更新状态的核心方法
   *
   * @param partial - 新的部分状态或返回新状态的函数
   * @param replace - 是否完全替换状态（而不是合并）
   *
   * 工作流程：
   * 1. 计算下一个状态（支持函数式更新）
   * 2. 使用 Object.is 比较新旧状态
   * 3. 如果状态发生变化，根据 replace 参数决定合并还是替换
   * 4. 通知所有监听器
   */
  const setState: StoreApi<TState>['setState'] = (partial, replace) => {
    // 计算下一个状态：如果 partial 是函数，则调用它获取新状态
    const nextState =
      typeof partial === 'function'
        ? (partial as (state: TState) => TState)(state)
        : partial

    // 使用 Object.is 进行浅比较，只有状态真正改变时才更新
    if (!Object.is(nextState, state)) {
      // 保存旧状态用于通知监听器
      const previousState = state

      // 更新状态：
      // - 如果 replace 为 true，或者 nextState 不是对象，则完全替换
      // - 否则，浅合并 nextState 到当前状态
      state =
        (replace ?? (typeof nextState !== 'object' || nextState === null))
          ? (nextState as TState)
          : Object.assign({}, state, nextState)

      // 通知所有监听器状态已更新
      listeners.forEach((listener) => listener(state, previousState))
    }
  }

  /**
   * getState 实现 - 获取当前状态
   * 直接返回闭包中的 state 变量
   */
  const getState: StoreApi<TState>['getState'] = () => state

  /**
   * getInitialState 实现 - 获取初始状态
   * 返回 store 创建时的初始状态（用于状态重置等场景）
   */
  const getInitialState: StoreApi<TState>['getInitialState'] = () =>
    initialState

  /**
   * subscribe 实现 - 订阅状态变化
   *
   * @param listener - 状态变化时的回调函数
   * @returns 取消订阅的函数
   *
   * 使用 Set.add 添加监听器，返回一个调用 Set.delete 的清理函数
   */
  const subscribe: StoreApi<TState>['subscribe'] = (listener) => {
    listeners.add(listener)
    // 返回取消订阅函数
    return () => listeners.delete(listener)
  }

  // 组装 Store API 对象
  const api = { setState, getState, getInitialState, subscribe }

  // 初始化状态：调用 createState 函数，传入 setState、getState 和完整的 api
  // 同时保存初始状态的引用
  const initialState = (state = createState(setState, getState, api))

  return api as any
}

/**
 * createStore - 创建 Zustand store 的入口函数
 *
 * 这是用户使用的主要 API。支持两种调用方式：
 *
 * @example
 * // 方式 1：直接传入初始化函数
 * const store = createStore((set, get) => ({
 *   count: 0,
 *   increment: () => set((state) => ({ count: state.count + 1 })),
 * }))
 *
 * @example
 * // 方式 2：柯里化形式（用于更好的类型推断）
 * const store = createStore<MyState>()((set, get) => ({
 *   // ...
 * }))
 *
 * 实现说明：
 * 如果传入了 createState 参数，直接调用 createStoreImpl；
 * 否则返回 createStoreImpl 本身（用于柯里化调用）。
 */
export const createStore = ((createState) =>
  createState ? createStoreImpl(createState) : createStoreImpl) as CreateStore
