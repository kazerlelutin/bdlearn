import { mount, StartClient } from "@solidjs/start/client";

const hash = window.location.hash.slice(1);
if (/^\/(?:\?lang=[a-zA-Z-]+|bd\/[a-zA-Z-]+\/[a-z0-9-]+(?:\/(?:bd|grammaire|vocabulaire))?(?:\?replique=[a-z0-9-]+)?)?$/.test(hash)) {
  window.location.replace(hash);
} else {
  mount(() => <StartClient />, document.getElementById("app")!);
}
