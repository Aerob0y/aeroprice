/** What moved it (UI-PG-015): a stand-in, its name alone, until the page is built. */
import type { Workspace } from "../../pages/workspace.js";

export function MovedPage(props: { ws: Workspace }) {
  const { shown, against } = props.ws;
  return <section className="pg-stand pg-stand-effect"><header><h2>What moved it</h2><p>{against ? `$ per passenger, ${against} to ${shown}` : `$ per passenger, ${shown}`}</p></header></section>;
}
