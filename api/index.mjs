import { loadConfig } from '../server/dist/config.js';
import { createApp } from '../server/dist/app.js';

const config = loadConfig();
const { app } = createApp(config);

export default app;
