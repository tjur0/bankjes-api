import "dotenv/config";

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { fetchBenchItemsByBboxRecursive } from "./api";
import {
  buildDatedDbPath,
  closeBenchDatabase,
  openBenchDatabaseFromEnv,
  upsertBenchItems,
} from "./db";
import { logger } from "./logger";

export * from "./types";
export * from "./api";
export * from "./geo";
export * from "./db";

const startBbox = {
  north: 53.8,
  east: 7.4,
  west: 3.1,
  south: 50.5,
};

const MAX_API_REQUEST_ITEMS = 100;
const OUT_DIR = "out";

async function main() {
  logger.start("Start recursive import van bankjes");

  mkdirSync(OUT_DIR, { recursive: true });
  const dbPath = join(OUT_DIR, buildDatedDbPath("benches"));
  logger.info(`Database: ${dbPath}`);

  const database = openBenchDatabaseFromEnv(dbPath);
  let insertedCount = 0;

  try {
    const stats = await fetchBenchItemsByBboxRecursive(
      startBbox,
      MAX_API_REQUEST_ITEMS,
      (items, bbox, depth) => {
        insertedCount += upsertBenchItems(database, items);
        logger.info(
          `${"  ".repeat(depth)}db write: ${items.length} features opgeslagen`,
        );
      },
    );

    logger.success(
      `Fetched ${stats.fetchedItems} items across ${stats.requests} requests and ${stats.leafBboxes} leaf bboxes.`,
    );
  } finally {
    closeBenchDatabase(database);
  }

  logger.box(`Inserted or updated ${insertedCount} benches.`);
}

main();
