/**
 * combine 中间件 - 状态合并工具
 *
 * 功能说明：
 * combine 是一个辅助函数，用于将初始状态对象与 store 创建函数返回的状态进行合并。
 * 它简化了在创建 store 时分离初始状态和派生状态/actions 的过程。
 *
 * 使用场景：
 * 1. 当你想要将状态数据和操作方法分开定义时
 * 2. 当你需要更好的类型推断，让 TypeScript 自动推断合并后的状态类型时
 *
 * 工作原理：
 * 1. 接收一个初始状态对象 (initialState)
 * 2. 接收一个创建函数 (create)，该函数可以访问 set、get 等 store API
 * 3. 将初始状态与创建函数的返回值使用 Object.assign 进行浅合并
 * 4. 创建函数返回的属性会覆盖初始状态中的同名属性
 *
 * 使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { combine } from 'zustand/middleware'
 *
 * const useStore = create(
 *   combine(
 *     // 初始状态
 *     { count: 0, name: 'zustand' },
 *     // 创建函数，返回 actions
 *     (set, get) => ({
 *       increment: () => set({ count: get().count + 1 }),
 *       updateName: (name: string) => set({ name }),
 *     })
 *   )
 * )
 *
 * // 使用时可以访问所有属性和方法
 * const { count, name, increment, updateName } = useStore()
 * ```
 *
 * 类型说明：
 * - T: 初始状态的类型
 * - U: 创建函数返回值的类型
 * - Mps: 中间件前置类型参数（用于中间件链式组合）
 * - Mcs: 中间件后置类型参数（用于中间件链式组合）
 * - Write<T, U>: 合并类型，U 中的属性会覆盖 T 中的同名属性
 */
import type { StateCreator, StoreMutatorIdentifier } from '../vanilla.ts'

/**
 * Write 类型工具
 * 用于创建一个新类型，将 T 中与 U 同名的属性移除，然后与 U 合并
 * 这确保了当 U 中有与 T 同名的属性时，U 的类型定义会覆盖 T
 *
 * @template T - 基础类型
 * @template U - 覆盖类型
 * @returns 合并后的类型，U 的属性会覆盖 T 的同名属性
 */
type Write<T, U> = Omit<T, keyof U> & U

/**
 * combine 函数
 *
 * @param initialState - 初始状态对象，包含 store 的基础数据
 * @param create - 状态创建函数，接收 set、get、api 参数，返回额外的状态和方法
 * @returns StateCreator - 返回一个可以传递给 create() 的状态创建器函数
 *
 * @template T - 初始状态类型，必须是对象
 * @template U - 创建函数返回值类型，必须是对象
 * @template Mps - 中间件前置类型参数数组
 * @template Mcs - 中间件后置类型参数数组
 */
export function combine<
  T extends object,
  U extends object,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
>(
  initialState: T,
  create: StateCreator<T, Mps, Mcs, U>,
): StateCreator<Write<T, U>, Mps, Mcs> {
  // 返回一个新的 StateCreator 函数
  // 该函数将初始状态与 create 函数的返回值合并
  // Object.assign({}, initialState, create(...args)) 的执行顺序：
  // 1. 创建空对象 {}
  // 2. 将 initialState 的属性复制到空对象
  // 3. 将 create 返回值的属性复制到对象（覆盖同名属性）
  return (...args) => Object.assign({}, initialState, (create as any)(...args))
}
