import { assertSafeBinding, loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
assertSafeBinding(config);
const { app } = createApp(config);

app.listen(config.port, config.host, (error?: Error) => {
  // Express reports a failed start, such as a port already in use, through this callback.
  if (error) {
    console.error(`Replaylab AI could not start: ${error.message}`);
    process.exit(1);
  }
  const url = `http://${config.host}:${config.port}`;
  console.log(`Replaylab AI is running at ${url}`);
  console.log(`To record an agent, set OPENAI_BASE_URL=${url}/v1`);
});
