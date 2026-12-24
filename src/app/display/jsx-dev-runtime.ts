/** The development build's JSX runtime: as jsx-runtime.ts, over React's development one. */
import * as React from "react/jsx-dev-runtime";
import { shortYearProps } from "./shortYearProps.js";

export { Fragment, type JSX } from "react/jsx-dev-runtime";

export const jsxDEV: typeof React.jsxDEV = (type, props, ...rest) => React.jsxDEV(type, shortYearProps(type, props), ...rest);
