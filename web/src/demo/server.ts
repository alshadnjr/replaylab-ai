/** Loads the in-page server after the first paint, because the database is a larger download. */
export const startDemoServer = async () => (await import('./backend')).startDemoServer();
