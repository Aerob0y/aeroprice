/** The JSX runtime the app is built with (`jsxImportSource` in tsconfig.json): React's own, with years shortened. */
import * as React from "react/jsx-runtime";
import { shortYearProps } from "./shortYearProps.js";

export { Fragment, type JSX } from "react/jsx-runtime";

type Jsx = typeof React.jsx;
export const jsx: Jsx = (type, props, key) => React.jsx(type, shortYearProps(type, props), key);
export const jsxs: Jsx = (type, props, key) => React.jsxs(type, shortYearProps(type, props), key);
