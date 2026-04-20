<p align="center">
  <img src="./docs/bear.jpg" />
</p>

[![Build Status](https://img.shields.io/github/actions/workflow/status/pmndrs/zustand/test.yml?branch=main&style=flat&colorA=000000&colorB=000000)](https://github.com/pmndrs/zustand/actions?query=workflow%3ATest)
[![Build Size](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fdeno.bundlejs.com%2F%3Fq%3Dzustand&query=%24.size.uncompressedSize&style=flat&label=bundle%20size&colorA=000000&colorB=000000)](https://bundlejs.com/?q=zustand)
[![Version](https://img.shields.io/npm/v/zustand?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/zustand)
[![Downloads](https://img.shields.io/npm/dt/zustand.svg?style=flat&colorA=000000&colorB=000000)](https://www.npmjs.com/package/zustand)
[![Discord Shield](https://img.shields.io/discord/740090768164651008?style=flat&colorA=000000&colorB=000000&label=discord&logo=discord&logoColor=ffffff)](https://discord.gg/poimandres)

<a href="https://dai-shi.github.io/zustand-banner-sponsorship/sponsors/" target="_blank" rel="noopener">
  <p align="center">
    <img src="https://dai-shi.github.io/zustand-banner-sponsorship/api/banner.png" />
  </p>
</a>

一个小巧、快速且可扩展的极简状态管理解决方案，采用简化的 flux 原则。基于 hooks 提供舒适的 API，没有样板代码，也不固执己见。

不要因为它可爱就小看它。它可是有爪子的，我们花了大量时间处理常见的陷阱，比如可怕的 [僵尸子组件问题](https://react-redux.js.org/api/hooks#stale-props-and-zombie-children)、[React 并发](https://github.com/bvaughn/rfcs/blob/useMutableSource/text/0000-use-mutable-source.md) 以及混合渲染器之间的 [context 丢失](https://github.com/facebook/react/issues/13332) 问题。它可能是 React 生态中唯一一个能正确处理所有这些问题的状态管理器。

你可以尝试在线 [演示](https://zustand-demo.pmnd.rs/) 并阅读 [文档](https://zustand.docs.pmnd.rs/)。

```bash
npm install zustand
```

:warning: 本文档是为 JavaScript 用户编写的。如果你是 TypeScript 用户，请务必查看我们的 [TypeScript 使用章节](#typescript-usage)。

## 首先创建一个 store

你的 store 就是一个 hook！你可以往里面放任何东西：原始值、对象、函数。状态必须以不可变的方式更新，`set` 函数会 [合并状态](./docs/guides/immutable-state-and-merging.md) 来帮助你实现这一点。

```jsx
import { create } from 'zustand'

const useBearStore = create((set) => ({
  bears: 0,
  increasePopulation: () => set((state) => ({ bears: state.bears + 1 })),
  removeAllBears: () => set({ bears: 0 }),
}))
```

## 然后绑定你的组件，就这么简单！

在任何地方使用这个 hook，不需要 providers。选择你的状态，组件会在状态变化时重新渲染。

```jsx
function BearCounter() {
  const bears = useBearStore((state) => state.bears)
  return <h1>{bears} around here ...</h1>
}

function Controls() {
  const increasePopulation = useBearStore((state) => state.increasePopulation)
  return <button onClick={increasePopulation}>one up</button>
}
```

### 为什么选择 zustand 而不是 redux？

- 简单且不固执己见
- 将 hooks 作为消费状态的主要方式
- 不需要用 context providers 包裹你的应用
- [可以瞬态更新组件（不触发渲染）](#transient-updates-for-often-occurring-state-changes)

### 为什么选择 zustand 而不是 context？

- 更少的样板代码
- 仅在状态变化时渲染组件
- 集中式、基于 action 的状态管理

---

# 使用技巧

## 获取整个状态

你可以这样做，但请记住这会导致组件在每次状态变化时都更新！

```jsx
const state = useBearStore()
```

## 选择多个状态切片

默认使用严格相等 (old === new) 来检测变化，这对于原子状态选取是高效的。

```jsx
const nuts = useBearStore((state) => state.nuts)
const honey = useBearStore((state) => state.honey)
```

如果你想构建一个包含多个状态选取的单个对象，类似于 redux 的 mapStateToProps，你可以使用 [useShallow](./docs/guides/prevent-rerenders-with-use-shallow.md) 来防止在选择器输出根据浅比较没有变化时进行不必要的重新渲染。

```jsx
import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

const useBearStore = create((set) => ({
  nuts: 0,
  honey: 0,
  treats: {},
  // ...
}))

// 对象选取，当 state.nuts 或 state.honey 变化时重新渲染组件
const { nuts, honey } = useBearStore(
  useShallow((state) => ({ nuts: state.nuts, honey: state.honey })),
)

// 数组选取，当 state.nuts 或 state.honey 变化时重新渲染组件
const [nuts, honey] = useBearStore(
  useShallow((state) => [state.nuts, state.honey]),
)

// 映射选取，当 state.treats 的顺序、数量或键值变化时重新渲染组件
const treats = useBearStore(useShallow((state) => Object.keys(state.treats)))
```

为了更好地控制重新渲染，你可以提供任意自定义的相等性函数（此示例需要使用 [`createWithEqualityFn`](./docs/migrations/migrating-to-v5.md#using-custom-equality-functions-such-as-shallow)）。

```jsx
const treats = useBearStore(
  (state) => state.treats,
  (oldTreats, newTreats) => compare(oldTreats, newTreats),
)
```

## 覆盖状态

`set` 函数有第二个参数，默认为 `false`。它不会合并状态，而是替换整个状态模型。注意不要清除你依赖的部分，比如 actions。

```jsx
const useFishStore = create((set) => ({
  salmon: 1,
  tuna: 2,
  deleteEverything: () => set({}, true), // 清除整个 store，包括 actions
  deleteTuna: () => set(({ tuna, ...rest }) => rest, true),
}))
```

## 异步 actions

准备好后直接调用 `set` 即可，zustand 不关心你的 actions 是否是异步的。

```jsx
const useFishStore = create((set) => ({
  fishies: {},
  fetch: async (pond) => {
    const response = await fetch(pond)
    set({ fishies: await response.json() })
  },
}))
```

## 在 actions 中读取状态

`set` 允许函数式更新 `set(state => result)`，但你仍然可以通过 `get` 在函数外部访问状态。

```jsx
const useSoundStore = create((set, get) => ({
  sound: 'grunt',
  action: () => {
    const sound = get().sound
    ...
```

## 在组件外部读写状态和响应变化

有时你需要以非响应式的方式访问状态或操作 store。对于这些情况，生成的 hook 附带了一些工具函数。

:warning: 不建议在 [React Server Components](https://github.com/reactjs/rfcs/blob/main/text/0188-server-components.md)（通常在 Next.js 13 及以上版本）中使用此技术添加状态。这可能导致意外的 bug 和用户隐私问题。更多详情请参见 [#2200](https://github.com/pmndrs/zustand/discussions/2200)。

```jsx
const useDogStore = create(() => ({ paw: true, snout: true, fur: true }))

// 获取非响应式的最新状态
const paw = useDogStore.getState().paw
// 监听所有变化，每次变化时同步触发
const unsub1 = useDogStore.subscribe(console.log)
// 更新状态，将触发监听器
useDogStore.setState({ paw: false })
// 取消订阅监听器
unsub1()

// 当然，你也可以像往常一样使用这个 hook
function Component() {
  const paw = useDogStore((state) => state.paw)
  ...
```

### 使用带选择器的 subscribe

如果你需要带选择器的订阅，`subscribeWithSelector` 中间件可以帮助你。

使用此中间件后，`subscribe` 接受额外的签名：

```ts
subscribe(selector, callback, options?: { equalityFn, fireImmediately }): Unsubscribe
```

```js
import { subscribeWithSelector } from 'zustand/middleware'
const useDogStore = create(
  subscribeWithSelector(() => ({ paw: true, snout: true, fur: true })),
)

// 监听选定的变化，在本例中是当 "paw" 变化时
const unsub2 = useDogStore.subscribe((state) => state.paw, console.log)
// Subscribe 也暴露了前一个值
const unsub3 = useDogStore.subscribe(
  (state) => state.paw,
  (paw, previousPaw) => console.log(paw, previousPaw),
)
// Subscribe 也支持可选的相等性函数
const unsub4 = useDogStore.subscribe(
  (state) => [state.paw, state.fur],
  console.log,
  { equalityFn: shallow },
)
// 订阅并立即触发
const unsub5 = useDogStore.subscribe((state) => state.paw, console.log, {
  fireImmediately: true,
})
```

## 不使用 React 的 zustand

Zustand 核心可以在不依赖 React 的情况下导入和使用。唯一的区别是 create 函数不返回 hook，而是返回 API 工具函数。

```jsx
import { createStore } from 'zustand/vanilla'

const store = createStore((set) => ...)
const { getState, setState, subscribe, getInitialState } = store

export default store
```

你可以使用从 v4 开始提供的 `useStore` hook 来使用 vanilla store。

```jsx
import { useStore } from 'zustand'
import { vanillaStore } from './vanillaStore'

const useBoundStore = (selector) => useStore(vanillaStore, selector)
```

:warning: 请注意，修改 `set` 或 `get` 的中间件不会应用于 `getState` 和 `setState`。

## 瞬态更新（用于频繁发生的状态变化）

subscribe 函数允许组件绑定到状态的一部分而不强制在变化时重新渲染。最好与 useEffect 结合使用以在卸载时自动取消订阅。当你被允许直接修改视图时，这可以产生 [显著的](https://codesandbox.io/s/peaceful-johnson-txtws) 性能提升。

```jsx
const useScratchStore = create((set) => ({ scratches: 0, ... }))

const Component = () => {
  // 获取初始状态
  const scratchRef = useRef(useScratchStore.getState().scratches)
  // 在挂载时连接到 store，在卸载时断开连接，在 ref 中捕获状态变化
  useEffect(() => useScratchStore.subscribe(
    state => (scratchRef.current = state.scratches)
  ), [])
  ...
```

## 厌倦了 reducers 和修改嵌套状态？试试 Immer！

处理嵌套结构很繁琐。你试过 [immer](https://github.com/mweststrate/immer) 吗？

```jsx
import { produce } from 'immer'

const useLushStore = create((set) => ({
  lush: { forest: { contains: { a: 'bear' } } },
  clearForest: () =>
    set(
      produce((state) => {
        state.lush.forest.contains = null
      }),
    ),
}))

const clearForest = useLushStore((state) => state.clearForest)
clearForest()
```

[或者，还有一些其他解决方案。](./docs/guides/updating-state.md#with-immer)

## 持久化中间件

你可以使用任何类型的存储来持久化你的 store 数据。

```jsx
import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

const useFishStore = create(
  persist(
    (set, get) => ({
      fishes: 0,
      addAFish: () => set({ fishes: get().fishes + 1 }),
    }),
    {
      name: 'food-storage', // 存储中项目的名称（必须唯一）
      storage: createJSONStorage(() => sessionStorage), // （可选）默认使用 'localStorage'
    },
  ),
)
```

[查看此中间件的完整文档。](./docs/reference/integrations/persisting-store-data.md)

## Immer 中间件

Immer 也可以作为中间件使用。

```jsx
import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'

const useBeeStore = create(
  immer((set) => ({
    bees: 0,
    addBees: (by) =>
      set((state) => {
        state.bees += by
      }),
  })),
)
```

## 离不开类似 redux 的 reducers 和 action types？

```jsx
const types = { increase: 'INCREASE', decrease: 'DECREASE' }

const reducer = (state, { type, by = 1 }) => {
  switch (type) {
    case types.increase:
      return { grumpiness: state.grumpiness + by }
    case types.decrease:
      return { grumpiness: state.grumpiness - by }
  }
}

const useGrumpyStore = create((set) => ({
  grumpiness: 0,
  dispatch: (args) => set((state) => reducer(state, args)),
}))

const dispatch = useGrumpyStore((state) => state.dispatch)
dispatch({ type: types.increase, by: 2 })
```

或者，直接使用我们的 redux 中间件。它会连接你的主 reducer，设置初始状态，并将 dispatch 函数添加到状态本身和 vanilla API 中。

```jsx
import { redux } from 'zustand/middleware'

const useGrumpyStore = create(redux(reducer, initialState))
```

## Redux 开发工具

安装 [Redux DevTools Chrome 扩展](https://chromewebstore.google.com/detail/redux-devtools/lmhkpmbekcpmknklioeibfkpmmfibljd) 以使用 devtools 中间件。

```jsx
import { devtools } from 'zustand/middleware'

// 与普通 action store 一起使用，将以 "setState" 记录 actions
const usePlainStore = create(devtools((set) => ...))
// 与 redux store 一起使用，将记录完整的 action 类型
const useReduxStore = create(devtools(redux(reducer, initialState)))
```

为多个 store 使用一个 redux devtools 连接

```jsx
import { devtools } from 'zustand/middleware'

// 与普通 action store 一起使用，将以 "setState" 记录 actions
const usePlainStore1 = create(devtools((set) => ..., { name, store: storeName1 }))
const usePlainStore2 = create(devtools((set) => ..., { name, store: storeName2 }))
// 与 redux store 一起使用，将记录完整的 action 类型
const useReduxStore1 = create(devtools(redux(reducer, initialState)), { name, store: storeName3 })
const useReduxStore2 = create(devtools(redux(reducer, initialState)), { name, store: storeName4 })
```

分配不同的连接名称会在 redux devtools 中分离 stores。这也有助于将不同的 stores 分组到不同的 redux devtools 连接中。

devtools 将 store 函数作为其第一个参数，你可以选择性地使用第二个参数来命名 store 或配置 [serialize](https://github.com/zalmoxisus/redux-devtools-extension/blob/master/docs/API/Arguments.md#serialize) 选项。

命名 store：`devtools(..., {name: "MyStore"})`，这将在 devtools 中创建一个名为 "MyStore" 的独立实例。

序列化选项：`devtools(..., { serialize: { options: true } })`。

#### 记录 Actions

与典型的 _combined reducers_ redux store 不同，devtools 只会记录每个独立 store 的 actions。查看组合 stores 的方法：https://github.com/pmndrs/zustand/issues/163

你可以通过传递第三个参数为每个 `set` 函数记录特定的 action 类型：

```jsx
const useBearStore = create(devtools((set) => ({
  ...
  eatFish: () => set(
    (prev) => ({ fishes: prev.fishes > 1 ? prev.fishes - 1 : 0 }),
    undefined,
    'bear/eatFish'
  ),
  ...
```

你也可以记录 action 的类型及其 payload：

```jsx
  ...
  addFishes: (count) => set(
    (prev) => ({ fishes: prev.fishes + count }),
    undefined,
    { type: 'bear/addFishes', count, }
  ),
  ...
```

如果没有提供 action 类型，默认为 "anonymous"。你可以通过提供 `anonymousActionType` 参数来自定义此默认值：

```jsx
devtools(..., { anonymousActionType: 'unknown', ... })
```

如果你想禁用 devtools（例如在生产环境中），可以通过提供 `enabled` 参数来自定义此设置：

```jsx
devtools(..., { enabled: false, ... })
```

## React context

使用 `create` 创建的 store 不需要 context providers。在某些情况下，你可能想要使用 contexts 进行依赖注入，或者如果你想用组件的 props 来初始化 store。由于普通的 store 是一个 hook，将它作为普通的 context 值传递可能会违反 hooks 规则。

从 v4 开始推荐的方法是使用 vanilla store。

```jsx
import { createContext, useContext } from 'react'
import { createStore, useStore } from 'zustand'

const store = createStore(...) // 不带 hooks 的 vanilla store

const StoreContext = createContext()

const App = () => (
  <StoreContext.Provider value={store}>
    ...
  </StoreContext.Provider>
)

const Component = () => {
  const store = useContext(StoreContext)
  const slice = useStore(store, selector)
  ...
```

## TypeScript 使用

基本的 TypeScript 使用不需要任何特殊处理，只需将 `create(...)` 写成 `create<State>()(...)` 即可...

```ts
import { create } from 'zustand'
import { devtools, persist } from 'zustand/middleware'
import type {} from '@redux-devtools/extension' // devtools 类型所需

interface BearState {
  bears: number
  increase: (by: number) => void
}

const useBearStore = create<BearState>()(
  devtools(
    persist(
      (set) => ({
        bears: 0,
        increase: (by) => set((state) => ({ bears: state.bears + by })),
      }),
      {
        name: 'bear-storage',
      },
    ),
  ),
)
```

更详细的 TypeScript 指南在 [这里](docs/learn/guides/beginner-typescript.md) 和 [这里](docs/learn/guides/advanced-typescript.md)。

## 最佳实践

- 你可能想知道如何组织代码以便更好地维护：[将 store 拆分为独立的切片](./docs/learn/guides/slices-pattern.md)。
- 这个不固执己见的库的推荐用法：[受 Flux 启发的实践](./docs/learn/guides/flux-inspired-practice.md)。
- [在 React 18 之前的版本中在 React 事件处理程序外部调用 actions](./docs/learn/guides/event-handler-in-pre-react-18.md)。
- [测试](./docs/learn/guides/testing.md)
- 更多内容请查看 [docs 文件夹](./docs/index.md)

## 第三方库

一些用户可能想要扩展 Zustand 的功能集，这可以使用社区制作的第三方库来完成。有关 Zustand 第三方库的信息，请访问 [文档](./docs/reference/integrations/third-party-libraries.md)。

## 与其他库的比较

- [zustand 与 React 其他状态管理库的区别](https://zustand.docs.pmnd.rs/learn/getting-started/comparison)
