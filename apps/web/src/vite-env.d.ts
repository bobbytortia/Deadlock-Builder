/// <reference types="vite/client" />
// The dataset is validated by the zod schema at runtime (dev) and cast in production,
// so it is typed `unknown` here; this also keeps tsc from loading the multi-MB JSON.
declare module '@data/dataset.json' {
  const dataset: unknown;
  export default dataset;
}
