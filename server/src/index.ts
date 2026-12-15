import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const { app } = createApp(config);

app.listen(config.port, config.host, () => {
  console.log(`Replaylab AI proxy and API listening on http://${config.host}:${config.port}`);
  console.log(`Set OPENAI_BASE_URL=http://${config.host}:${config.port}/v1 to trace agents.`);
});
