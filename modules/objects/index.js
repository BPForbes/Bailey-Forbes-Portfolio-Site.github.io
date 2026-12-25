import { disk } from "./disk.js";
import { keys } from "./keys.js";
import { layMaterials } from "./metal.js";
import { notebook } from "./notebook.js";
import { mountStage } from "./stage.js";
const KINDS = { disk, keys, notebook };
function mountObject(host) {
  const kind = KINDS[host.getAttribute("data-object") ?? ""];
  if (!kind) return;
  layMaterials();
  mountStage(host, kind);
}
export {
  mountObject
};
