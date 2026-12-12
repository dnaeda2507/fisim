import { createApp } from "./app.js";
import { config, loadSecrets } from "./config.js";

const secrets = await loadSecrets();
createApp(secrets).listen(config.port, () => console.log(`API listening on :${config.port}`));
