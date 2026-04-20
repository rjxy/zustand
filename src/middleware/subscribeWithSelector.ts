/**
 * subscribeWithSelector 中间件 - 选择性订阅
 *
 * 功能说明：
 * subscribeWithSelector 中间件增强了 zustand 的 subscribe 方法，
 * 允许你只监听状态的特定部分，而不是整个状态对象。
 * 这可以显著减少不必要的回调执行，提升性能。
 *
 * 主要特性：
 * 1. 选择性监听 - 使用选择器 (selector) 只监听状态的特定部分
 * 2. 自定义相等性检查 - 使用 equalityFn 自定义比较逻辑
 * 3. 立即触发 - 可选择在订阅时立即触发一次回调
 * 4. 向后兼容 - 保留原始的 subscribe 用法
 *
 * 基本使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { subscribeWithSelector } from 'zustand/middleware'
 *
 * const useStore = create(
 *   subscribeWithSelector((set) => ({
 *     count: 0,
 *     name: 'zustand',
 *     increment: () => set((state) => ({ count: state.count + 1 })),
 *     setName: (name: string) => set({ name }),
 *   }))
 * )
 *
 * // 方式一：监听整个状态（原始用法）
 * const unsub1 = useStore.subscribe((state, prevState) => {
 *   console.log('状态变化:', state)
 * })
 *
 * // 方式二：只监听 count 的变化
 * const unsub2 = useStore.subscribe(
 *   (state) => state.count,  // 选择器
 *   (count, prevCount) => {  // 监听器
 *     console.log('count 变化:', prevCount, '->', count)
 *   }
 * )
 *
 * // 现在调用 setName 不会触发 unsub2 的回调
 * useStore.getState().setName('new name')  // unsub2 不会被调用
 * useStore.getState().increment()  // unsub2 会被调用
 * ```
 *
 * 高级用法：
 * ```typescript
 * // 使用自定义相等性检查
 * const unsub = useStore.subscribe(
 *   (state) => state.user,
 *   (user, prevUser) => {
 *     console.log('用户变化:', user)
 *   },
 *   {
 *     // 使用浅比较代替默认的 Object.is
 *     equalityFn: (a, b) => a.id === b.id && a.name === b.name,
 *     // 订阅时立即触发一次
 *     fireImmediately: true,
 *   }
 * )
 *
 * // 监听派生数据
 * const unsub = useStore.subscribe(
 *   (state) => state.items.filter(item => item.completed),
 *   (completedItems) => {
 *     console.log('已完成项目数:', completedItems.length)
 *   },
 *   {
 *     // 比较数组长度而非引用
 *     equalityFn: (a, b) => a.length === b.length,
 *   }
 * )
 * ```
 *
 * 性能优化提示：
 * 1. 选择器应该返回尽可能小的数据片段
 * 2. 避免在选择器中创建新对象/数组（会导致每次都触发）
 * 3. 对于复杂对象，考虑使用 shallow 或自定义 equalityFn
 */

import type { StateCreator, StoreMutatorIdentifier } from '../vanilla.ts'

/**
 * SubscribeWithSelector 类型
 * subscribeWithSelector 中间件的公开类型签名
 */
type SubscribeWithSelector = <
  T,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
>(
  initializer: StateCreator<
    T,
    [...Mps, ['zustand/subscribeWithSelector', never]],
    Mcs
  >,
) => StateCreator<T, Mps, [['zustand/subscribeWithSelector', never], ...Mcs]>

/**
 * Write 类型工具
 * 将 T 中与 U 重叠的属性移除，然后与 U 合并
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * WithSelectorSubscribe 类型
 * 表示添加了选择性订阅功能后的 store 类型
 */
type WithSelectorSubscribe<S> = S extends { getState: () => infer T }
  ? Write<S, StoreSubscribeWithSelector<T>>
  : never

/**
 * 声明模块扩展
 * 向 vanilla store 的 StoreMutators 接口添加 subscribeWithSelector 中间件的类型定义
 */
declare module '../vanilla' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface StoreMutators<S, A> {
    ['zustand/subscribeWithSelector']: WithSelectorSubscribe<S>
  }
}

/**
 * StoreSubscribeWithSelector 类型
 * 定义增强后的 subscribe 方法类型
 *
 * 支持两种调用方式：
 * 1. 传统方式：subscribe(listener) - 监听整个状态
 * 2. 选择器方式：subscribe(selector, listener, options?) - 监听状态的特定部分
 *
 * @property equalityFn - 可选的相等性比较函数，默认使用 Object.is
 * @property fireImmediately - 是否在订阅时立即触发一次回调
 */
type StoreSubscribeWithSelector<T> = {
  subscribe: {
    /**
     * 传统订阅方式
     * 监听整个状态的变化
     *
     * @param listener - 状态变化时调用的回调函数
     * @returns 取消订阅的函数
     */
    (listener: (selectedState: T, previousSelectedState: T) => void): () => void

    /**
     * 选择性订阅方式
     * 使用选择器监听状态的特定部分
     *
     * @template U - 选择器返回的类型
     * @param selector - 从状态中提取需要监听部分的函数
     * @param listener - 当选中的部分变化时调用的回调函数
     * @param options - 可选配置
     * @param options.equalityFn - 相等性比较函数，默认为 Object.is
     * @param options.fireImmediately - 是否在订阅时立即触发一次，默认为 false
     * @returns 取消订阅的函数
     */
    <U>(
      selector: (state: T) => U,
      listener: (selectedState: U, previousSelectedState: U) => void,
      options?: {
        equalityFn?: (a: U, b: U) => boolean
        fireImmediately?: boolean
      },
    ): () => void
  }
}

/**
 * SubscribeWithSelectorImpl 类型
 * subscribeWithSelector 中间件的内部实现类型
 */
type SubscribeWithSelectorImpl = <T extends object>(
  storeInitializer: StateCreator<T, [], []>,
) => StateCreator<T, [], []>

/**
 * subscribeWithSelector 中间件的核心实现
 *
 * 工作原理：
 * 1. 保存原始的 subscribe 方法
 * 2. 用新的 subscribe 方法替换它，新方法支持选择器
 * 3. 当使用选择器时：
 *    a. 维护一个 currentSlice 变量存储当前选中的值
 *    b. 在每次状态变化时，用选择器计算新值
 *    c. 使用 equalityFn 比较新旧值
 *    d. 只有当值不相等时才调用监听器
 * 4. 当不使用选择器时，直接使用传统的 subscribe 行为
 */
const subscribeWithSelectorImpl: SubscribeWithSelectorImpl =
  (fn) => (set, get, api) => {
    type S = ReturnType<typeof fn>
    type Listener = (state: S, previousState: S) => void

    // 保存原始的 subscribe 方法
    const origSubscribe = api.subscribe as (listener: Listener) => () => void

    // 替换 subscribe 方法
    api.subscribe = ((selector: any, optListener: any, options: any) => {
      // 如果没有提供 optListener，说明使用的是传统方式
      // selector 实际上就是 listener
      let listener: Listener = selector

      if (optListener) {
        // 使用选择器方式
        // 获取相等性比较函数，默认使用 Object.is
        const equalityFn = options?.equalityFn || Object.is

        // 获取当前选中的值
        let currentSlice = selector(api.getState())

        // 创建包装后的监听器
        listener = (state) => {
          // 使用选择器计算新的值
          const nextSlice = selector(state)

          // 使用相等性函数比较
          if (!equalityFn(currentSlice, nextSlice)) {
            // 值发生变化，保存旧值并更新当前值
            const previousSlice = currentSlice
            // 调用用户的监听器，传入新值和旧值
            optListener((currentSlice = nextSlice), previousSlice)
          }
        }

        // 如果配置了 fireImmediately，立即触发一次回调
        // 此时 previousState 和 currentState 相同
        if (options?.fireImmediately) {
          optListener(currentSlice, currentSlice)
        }
      }

      // 使用原始的 subscribe 方法注册监听器
      return origSubscribe(listener)
    }) as any

    // 调用原始的状态创建器函数
    const initialState = fn(set, get, api)
    return initialState
  }

/**
 * subscribeWithSelector 中间件导出
 * 通过类型断言将内部实现转换为公开的类型签名
 */
export const subscribeWithSelector =
  subscribeWithSelectorImpl as unknown as SubscribeWithSelector
