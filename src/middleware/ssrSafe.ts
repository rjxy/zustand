/**
 * ssrSafe 中间件 - 服务端渲染安全保护
 *
 * 功能说明：
 * ssrSafe 是一个实验性中间件，用于在服务端渲染 (SSR) 环境中保护 zustand store。
 * 它会在服务端环境中禁用 setState 操作，防止意外的状态修改。
 *
 * ⚠️ 注意：这是实验性功能，API 可能在最终版本前发生变更。
 * 参考讨论：https://github.com/pmndrs/zustand/discussions/2740
 *
 * 问题背景：
 * 在 SSR 环境中，zustand store 是在服务器上创建的。如果在服务端渲染过程中
 * 不小心调用了 setState，可能会导致：
 * 1. 状态在不同请求之间泄漏（因为服务器上的 store 可能被多个请求共享）
 * 2. 水合不匹配（服务端和客户端状态不一致）
 * 3. 难以追踪的 bug
 *
 * 解决方案：
 * ssrSafe 中间件在 SSR 环境中将 setState 替换为一个会抛出错误的函数，
 * 这样任何尝试在服务端修改状态的操作都会立即失败并报错。
 *
 * 使用示例：
 * ```typescript
 * import { create } from 'zustand'
 * import { ssrSafe } from 'zustand/middleware'
 *
 * const useStore = create(
 *   ssrSafe(
 *     (set) => ({
 *       count: 0,
 *       increment: () => set((state) => ({ count: state.count + 1 })),
 *     }),
 *     // 可选：自定义 SSR 检测逻辑
 *     typeof window === 'undefined'
 *   )
 * )
 *
 * // 在服务端渲染时
 * useStore.getState().increment() // 抛出错误: "Cannot set state of Zustand store in SSR"
 *
 * // 在客户端
 * useStore.getState().increment() // 正常工作
 * ```
 *
 * 与其他中间件组合：
 * ```typescript
 * import { create } from 'zustand'
 * import { persist, ssrSafe } from 'zustand/middleware'
 *
 * const useStore = create(
 *   persist(
 *     ssrSafe(
 *       (set) => ({
 *         count: 0,
 *         increment: () => set((state) => ({ count: state.count + 1 })),
 *       })
 *     ),
 *     { name: 'my-store' }
 *   )
 * )
 * ```
 *
 * 注意事项：
 * 1. 这个中间件主要用于开发阶段帮助发现问题
 * 2. 生产环境中应该通过正确的架构来避免 SSR 中的状态修改
 * 3. 读取状态 (getState) 在 SSR 中是允许的
 */

import type { StateCreator, StoreMutatorIdentifier } from '../vanilla.ts'

/**
 * ssrSafe 中间件函数
 *
 * @param config - 原始的状态创建器函数
 * @param isSSR - 是否处于 SSR 环境（默认通过检测 window 是否存在来判断）
 * @returns 增强后的状态创建器，在 SSR 环境中会阻止 setState 调用
 *
 * @template T - 状态类型（必须是对象）
 * @template U - 创建器返回类型（必须是对象）
 * @template Mps - 中间件前置类型参数
 * @template Mcs - 中间件后置类型参数
 *
 * 工作原理：
 * 1. 检查是否处于 SSR 环境
 * 2. 如果不是 SSR，直接返回原始配置函数的结果
 * 3. 如果是 SSR：
 *    a. 创建一个会抛出错误的 ssrSet 函数
 *    b. 将 api.setState 替换为 ssrSet
 *    c. 将 ssrSet 作为 set 参数传递给配置函数
 *
 * 这意味着：
 * - 在 SSR 环境中，任何调用 set() 或 api.setState() 的操作都会抛出错误
 * - get() 和其他读取操作不受影响
 * - 初始状态仍然会正常创建（因为 config 函数会被调用）
 */
// 这是实验性中间件。在最终确定之前可能会有变更。
// https://github.com/pmndrs/zustand/discussions/2740
// TODO: 对中间件名称不太满意。稍后会重新审视。
export function ssrSafe<
  T extends object,
  U extends object,
  Mps extends [StoreMutatorIdentifier, unknown][] = [],
  Mcs extends [StoreMutatorIdentifier, unknown][] = [],
>(
  config: StateCreator<T, Mps, Mcs, U>,
  isSSR: boolean = typeof window === 'undefined',
): StateCreator<T, Mps, Mcs, U> {
  return (set, get, api) => {
    // 如果不是 SSR 环境，正常执行配置函数
    if (!isSSR) {
      return config(set, get, api)
    }

    // SSR 环境：创建一个抛出错误的 setState 替代函数
    const ssrSet = () => {
      throw new Error('Cannot set state of Zustand store in SSR')
    }

    // 替换 api.setState 为错误抛出函数
    api.setState = ssrSet

    // 使用 ssrSet 作为 set 参数调用配置函数
    // 这样配置函数内部的 set 调用也会受到保护
    return config(ssrSet as never, get, api)
  }
}
