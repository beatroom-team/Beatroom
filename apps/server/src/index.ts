import { loadConfig } from "./config.js";
import { connectDatabase, disconnectDatabase } from "./db/connect.js";
import { startKeepAwake } from "./keepAwake.js";
import { logger } from "./logger.js";
import { createJudgeFromConfig } from "./scoring/judge.js";
import { createBeatroomServer } from "./server.js";

// Server entry point (guide §5.1): bootstrap only, no game logic.
const config = loadConfig();
const generateJudgeComment = createJudgeFromConfig(config, logger);
logger.info(
  "server",
  generateJudgeComment
    ? "AI judge: LLM comments on"
    : "AI judge: no LLM_API_KEY, using template comments",
);
const { httpServer, io, persistence } = createBeatroomServer({
  clientOrigins: config.clientOrigins,
  generateJudgeComment,
});

httpServer.listen(config.port, () => {
  logger.info("server", `Listening on port ${config.port}`);
});

const stopKeepAwake = startKeepAwake({ publicUrl: config.publicUrl, logger });

void connectDatabase(config.mongodbUri, logger);

function shutdown(signal: NodeJS.Signals): void {
  logger.info("server", `Received ${signal}, shutting down`);
  stopKeepAwake();
  persistence.stopAll();
  void io.close(() => {
    httpServer.close(() => {
      void disconnectDatabase(logger).finally(() => {
        process.exit(0);
      });
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
