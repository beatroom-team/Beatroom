import mongoose from "mongoose";
import { logger, type Logger } from "../logger.js";

export type MongooseConnector = (uri: string) => Promise<unknown>;

const defaultConnector: MongooseConnector = (uri) =>
  mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });

/**
 * Connects Mongoose to MongoDB. Failures are logged without leaking credentials and are
 * non-fatal so `/api/health` and live rooms stay reachable (guide §5.1, §5.7).
 */
export async function connectDatabase(
  uri: string,
  log: Logger = logger,
  connect: MongooseConnector = defaultConnector,
): Promise<boolean> {
  try {
    await connect(uri);
    log.info("db", "Connected to MongoDB");
    return true;
  } catch (err) {
    log.error("db", "MongoDB connection failed; server will continue without DB", err);
    return false;
  }
}

export async function disconnectDatabase(log: Logger = logger): Promise<void> {
  if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) return;
  try {
    await mongoose.disconnect();
    log.info("db", "Disconnected from MongoDB");
  } catch (err) {
    log.error("db", "Error disconnecting from MongoDB", err);
  }
}
