/**
 * immer 中间件 - 不可变状态更新助手
 *
 * 功能说明：
 * immer 中间件集成了 Immer 库，允许你使用可变的写法来更新状态，
 * 而 Immer 会在底层自动处理不可变更新。这大大简化了嵌套对象/数组的状态更新操作。
 *
 * 主要特性：
 * 1. 使用可变语法更新状态 - 直接修改 draft 对象，如 state.count++
 * 2. 自动生成不可变更新 - Immer 在底层生成新的状态对象
 * 3. 完全类型安全 - 保持 TypeScript 类型推断
 * 4. 支持嵌套更新 - 轻松更新深层嵌套的对象和数组
 *
 * 使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { immer } from 'zustand/middleware/immer'
 *
 * interface State {
 *   users: { id: number; name: string; profile: { age: number } }[]
 *   addUser: (user: State['users'][0]) => void
 *   updateUserAge: (userId: number, newAge: number) => void
 * }
 *
 * const useStore = create<State>()(
 *   immer((set) => ({
 *     users: [],
 *
 *     // 可以直接使用可变语法
 *     addUser: (user) => set((state) => {
 *       state.users.push(user)  // 直接 push，不需要展开运算符
 *     }),
 *
 *     // 轻松更新嵌套属性
 *     updateUserAge: (userId, newAge) => set((state) => {
 *       const user = state.users.find(u => u.id === userId)
 *       if (user) {
 *         user.profile.age = newAge  // 直接修改嵌套属性
 *       }
 *     }),
 *   }))
 * )
 * ```
 *
 * 对比：不使用 immer vs 使用 immer
 * ```typescript
 * // 不使用 immer - 需要手动处理不可变更新
 * updateUserAge: (userId, newAge) => set((state) => ({
 *   users: state.users.map(user =>
 *     user.id === userId
 *       ? { ...user, profile: { ...user.profile, age: newAge } }
 *       : user
 *   )
 * }))
 *
 * // 使用 immer - 简洁直观的可变写法
 * updateUserAge: (userId, newAge) => set((state) => {
 *   const user = state.users.find(u => u.id === userId)
 *   if (user) user.profile.age = newAge
 * })
 * ```
 *
 * 注意事项：
 * 1. 需要额外安装 immer 依赖：npm install immer
 * 2. 在 set 回调中不需要返回新状态，直接修改 draft 即可
 * 3. 如果你返回了一个新对象，它会替换整个状态（与普通 set 行为一致）
 */

import { produce } from 'immer'
import type { Draft } from 'immer'
import type { StateCreator, StoreMutatorIdentifier } from '../vanilla.ts'

/**
 * Immer 类型
 * immer 中间件的公开类型签名
 *
 * @template T - 状态类型
 * @template Mps - 中间件前置类型参数
 * @template Mcs - 中间件后置类型参数
 * @template U - 初始化函数返回类型
 */
type Immer = <
  T,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
  U = T,
>(
  initializer: StateCreator<T, [...Mps, ['zustand/immer', never]], Mcs, U>,
) => StateCreator<T, Mps, [['zustand/immer', never], ...Mcs], U>

/**
 * 声明模块扩展
 * 向 vanilla store 的 StoreMutators 接口添加 immer 中间件的类型定义
 */
declare module '../vanilla' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface StoreMutators<S, A> {
    ['zustand/immer']: WithImmer<S>
  }
}

/**
 * Write 类型工具
 * 将 T 中与 U 重叠的属性移除，然后与 U 合并
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * SkipTwo 类型工具
 * 从元组类型中跳过前两个元素，返回剩余元素
 * 用于处理 setState 的额外参数（在 state 和 replace 之后）
 */
type SkipTwo<T> = T extends { length: 0 }
  ? []
  : T extends { length: 1 }
    ? []
    : T extends { length: 0 | 1 }
      ? []
      : T extends [unknown, unknown, ...infer A]
        ? A
        : T extends [unknown, unknown?, ...infer A]
          ? A
          : T extends [unknown?, unknown?, ...infer A]
            ? A
            : never

/**
 * SetStateType 类型工具
 * 从 setState 参数类型中提取非函数类型的状态
 * 排除函数类型，因为函数类型的参数需要特殊处理（使用 Immer 的 produce）
 */
type SetStateType<T extends unknown[]> = Exclude<T[0], (...args: any[]) => any>

/**
 * WithImmer 类型
 * 表示添加了 immer 功能后的 store 类型
 */
type WithImmer<S> = Write<S, StoreImmer<S>>

/**
 * StoreImmer 类型
 * 定义 immer 增强后的 setState 类型
 *
 * setState 的第一个参数现在可以是：
 * 1. 部分状态对象 (Partial<S>) - 与原始行为相同
 * 2. 完整状态对象 (S) - 与原始行为相同
 * 3. Immer 更新函数 ((state: Draft<S>) => void) - 新增的 Immer 风格更新
 *
 * 当使用函数时：
 * - 如果函数没有返回值（返回 void），Immer 会根据对 draft 的修改生成新状态
 * - 如果函数返回一个新对象，该对象会替换整个状态
 */
type StoreImmer<S> = S extends {
  setState: infer SetState
}
  ? SetState extends {
      (...args: infer A1): infer Sr1
      (...args: infer A2): infer Sr2
    }
    ? {
        // 理想情况下，我们希望从 A1 类型推断 nextStateOrUpdater 的 T 类型，
        // 但这是不可行的，因为它是与部分类型的交集类型
        setState(
          nextStateOrUpdater:
            | SetStateType<A2>
            | Partial<SetStateType<A2>>
            | ((state: Draft<SetStateType<A2>>) => void),
          shouldReplace?: false,
          ...args: SkipTwo<A1>
        ): Sr1
        setState(
          nextStateOrUpdater:
            | SetStateType<A2>
            | ((state: Draft<SetStateType<A2>>) => void),
          shouldReplace: true,
          ...args: SkipTwo<A2>
        ): Sr2
      }
    : never
  : never

/**
 * ImmerImpl 类型
 * immer 中间件的内部实现类型
 */
type ImmerImpl = <T>(
  storeInitializer: StateCreator<T, [], []>,
) => StateCreator<T, [], []>

/**
 * immer 中间件的核心实现
 *
 * 工作原理：
 * 1. 拦截 store.setState 方法
 * 2. 检查更新器是否为函数
 * 3. 如果是函数，使用 Immer 的 produce 包装它
 * 4. produce 会创建一个 draft（状态的代理），允许直接修改
 * 5. 所有对 draft 的修改会被追踪，最终生成一个新的不可变状态
 *
 * @param initializer - 原始的状态初始化函数
 * @returns 增强后的状态初始化函数
 */
const immerImpl: ImmerImpl = (initializer) => (set, get, store) => {
  type T = ReturnType<typeof initializer>

  // 重写 setState 方法以支持 Immer 风格的更新
  store.setState = (updater, replace, ...args) => {
    // 如果 updater 是函数，使用 Immer 的 produce 包装
    // 如果是对象，直接使用
    const nextState = (
      typeof updater === 'function' ? produce(updater as any) : updater
    ) as ((s: T) => T) | T | Partial<T>

    // 调用原始的 set 函数
    return set(nextState, replace as any, ...args)
  }

  // 使用修改后的 setState 调用原始初始化函数
  return initializer(store.setState, get, store)
}

/**
 * immer 中间件导出
 * 通过类型断言将内部实现转换为公开的类型签名
 */
export const immer = immerImpl as unknown as Immer
