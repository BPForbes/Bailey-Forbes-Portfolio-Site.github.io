/**
 * The moving objects that stand for projects. A page asks for one with
 * `<div data-object="keys">`; src/site.ts loads this file when the visitor is
 * close to it, so a page without one never does.
 */
import { disk } from "./disk.js";
import { files } from "./files.js";
import { history } from "./history.js";
import { keys } from "./keys.js";
import { machine } from "./machine.js";
import { layMaterials } from "./metal.js";
import { notebook } from "./notebook.js";
import { room } from "./room.js";
import { mountStage, type ObjectKind } from "./stage.js";

const KINDS: Readonly<Record<string, ObjectKind>> = { disk, files, history, keys, machine, notebook, room };

export function mountObject(host: HTMLElement): void {
  const kind = KINDS[host.getAttribute("data-object") ?? ""];
  if (!kind) return;
  layMaterials();
  mountStage(host, kind);
}
