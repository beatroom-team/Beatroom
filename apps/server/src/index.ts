import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

// Server entry point (guide §5.1). Socket.io, CORS, logger and Mongoose wire in #20.
const config = loadConfig();
const app = createApp();
const httpServer = createServer(app);

httpServer.listen(config.port, () => {
  process.stdout.write(`beatroom-server listening on port ${config.port}\n`);
});

function shutdown(signal: NodeJS.Signals): void {
  process.stdout.write(`Received ${signal}, shutting down beatroom-server\n`);
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
