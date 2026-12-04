import Database from "better-sqlite3";
import type { Database as BetterSqliteDatabase } from "better-sqlite3";

import { Bbox, BenchItem } from "./types";

export interface BenchDbOptions {
  dbPath: string;
  spatialiteExtensionPath?: string;
  requireSpatialite?: boolean;
}

export interface BenchDatabase {
  db: BetterSqliteDatabase;
  spatialiteEnabled: boolean;
}

function getProcessEnv(): Record<string, string | undefined> {
  const processRef = (
    globalThis as {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process;

  return processRef?.env ?? {};
}

function ensureQgisBinInPath(qgisBinPath?: string): void {
  if (!qgisBinPath) {
    return;
  }

  const processRef = (
    globalThis as {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process;

  if (!processRef?.env) {
    return;
  }

  const currentPath = processRef.env.Path ?? processRef.env.PATH ?? "";
  const isAlreadyIncluded = currentPath
    .split(";")
    .some(
      (part) => part.trim().toLowerCase() === qgisBinPath.trim().toLowerCase(),
    );

  if (!isAlreadyIncluded) {
    processRef.env.Path = `${qgisBinPath};${currentPath}`;
    processRef.env.PATH = processRef.env.Path;
  }
}

export function buildDatedDbPath(baseName: string, date = new Date()): string {
  const isoDate = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");

  return `${baseName}-${isoDate}.db`;
}

export function openBenchDatabaseFromEnv(dbPath: string): BenchDatabase {
  const env = getProcessEnv();
  const spatialiteExtensionPath = env.SPATIALITE_EXTENSION_PATH;
  const qgisBinPath = env.QGIS_BIN_PATH;

  ensureQgisBinInPath(qgisBinPath);

  return openBenchDatabase({
    dbPath,
    spatialiteExtensionPath,
    requireSpatialite: true,
  });
}

export function openBenchDatabase(options: BenchDbOptions): BenchDatabase {
  const db = new Database(options.dbPath);

  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS benches (
      id INTEGER PRIMARY KEY,
      idx INTEGER NOT NULL,
      bench_type INTEGER NOT NULL,
      recent_updated INTEGER NOT NULL,
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      town TEXT NOT NULL,
      address TEXT NOT NULL,
      rating INTEGER NOT NULL
    );
  `);

  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_benches_lat_lon ON benches(lat, lon);",
  );

  let spatialiteEnabled = false;
  const requireSpatialite = options.requireSpatialite === true;

  if (options.spatialiteExtensionPath) {
    try {
      db.loadExtension(options.spatialiteExtensionPath);
    } catch (error) {
      db.close();
      throw new Error(
        `Failed to load SpatiaLite extension at '${options.spatialiteExtensionPath}'. ` +
          "Check your DLL path and that the extension matches your SQLite runtime.",
      );
    }

    spatialiteEnabled = true;

    try {
      db.exec("SELECT InitSpatialMetaData(1);");
    } catch {
      // Spatial metadata may already exist.
    }

    const hasGeomColumn = db
      .prepare("SELECT 1 FROM pragma_table_info('benches') WHERE name = 'geom'")
      .get();

    if (!hasGeomColumn) {
      db.exec(
        "SELECT AddGeometryColumn('benches', 'geom', 4326, 'POINT', 'XY');",
      );
    }

    try {
      db.exec("SELECT CreateSpatialIndex('benches', 'geom');");
    } catch {
      // Spatial index may already exist.
    }
  }

  if (requireSpatialite && !spatialiteEnabled) {
    db.close();
    throw new Error(
      "SpatiaLite is required, but no extension path was provided. " +
        "Pass BenchDbOptions.spatialiteExtensionPath.",
    );
  }

  if (spatialiteEnabled) {
    const hasGeomColsTable = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'geometry_columns'",
      )
      .get();
    const hasSpatialRefTable = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'spatial_ref_sys'",
      )
      .get();
    const hasGeomColumn = db
      .prepare("SELECT 1 FROM pragma_table_info('benches') WHERE name = 'geom'")
      .get();

    if (!hasGeomColsTable || !hasSpatialRefTable || !hasGeomColumn) {
      db.close();
      throw new Error(
        "SpatiaLite metadata initialization failed. Missing geometry_columns/spatial_ref_sys/geom.",
      );
    }
  }

  return { db, spatialiteEnabled };
}

export function closeBenchDatabase(database: BenchDatabase): void {
  database.db.close();
}

export function upsertBenchItems(
  database: BenchDatabase,
  items: BenchItem[],
): number {
  if (items.length === 0) {
    return 0;
  }

  const stmt = database.spatialiteEnabled
    ? database.db.prepare(`
        INSERT INTO benches (
          id, idx, bench_type, recent_updated, lat, lon, town, address, rating, geom
        ) VALUES (
          @id, @idx, @bench_type, @recent_updated, @lat, @lon, @town, @address, @rating, MakePoint(@lon, @lat, 4326)
        )
        ON CONFLICT(id) DO UPDATE SET
          idx = excluded.idx,
          bench_type = excluded.bench_type,
          recent_updated = excluded.recent_updated,
          lat = excluded.lat,
          lon = excluded.lon,
          town = excluded.town,
          address = excluded.address,
          rating = excluded.rating,
          geom = excluded.geom;
      `)
    : database.db.prepare(`
        INSERT INTO benches (
          id, idx, bench_type, recent_updated, lat, lon, town, address, rating
        ) VALUES (
          @id, @idx, @bench_type, @recent_updated, @lat, @lon, @town, @address, @rating
        )
        ON CONFLICT(id) DO UPDATE SET
          idx = excluded.idx,
          bench_type = excluded.bench_type,
          recent_updated = excluded.recent_updated,
          lat = excluded.lat,
          lon = excluded.lon,
          town = excluded.town,
          address = excluded.address,
          rating = excluded.rating;
      `);

  const insertMany = database.db.transaction((rows: BenchItem[]) => {
    for (const row of rows) {
      stmt.run(row);
    }
  });

  insertMany(items);
  return items.length;
}

export function saveBenchItemsToDatabase(
  dbPath: string,
  items: BenchItem[],
): number {
  const database = openBenchDatabaseFromEnv(dbPath);

  try {
    return upsertBenchItems(database, items);
  } finally {
    closeBenchDatabase(database);
  }
}

export function getBenchItemsInBbox(
  database: BenchDatabase,
  bbox: Bbox,
): BenchItem[] {
  if (database.spatialiteEnabled) {
    return database.db
      .prepare(
        `
          SELECT id, idx, bench_type, recent_updated, lat, lon, town, address, rating
          FROM benches
          WHERE MbrIntersects(geom, BuildMbr(@west, @south, @east, @north, 4326));
        `,
      )
      .all(bbox) as BenchItem[];
  }

  return database.db
    .prepare(
      `
        SELECT id, idx, bench_type, recent_updated, lat, lon, town, address, rating
        FROM benches
        WHERE lat BETWEEN @south AND @north
          AND lon BETWEEN @west AND @east;
      `,
    )
    .all(bbox) as BenchItem[];
}
