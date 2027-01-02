import { disk } from "./disk.js";
import { files } from "./files.js";
import { history } from "./history.js";
import { keys } from "./keys.js";
import { machine } from "./machine.js";
import { layMaterials } from "./metal.js";
import { notebook } from "./notebook.js";
import { room } from "./room.js";
import { mountStage } from "./stage.js";
const KINDS = { disk, files, history, keys, machine, notebook, room };
function mountObject(host) {
  const kind = KINDS[host.getAttribute("data-object") ?? ""];
  if (!kind) return;
  layMaterials();
  mountStage(host, kind);
}
export {
  mountObject
};
