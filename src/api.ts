import {
  getSquareMetersOfBbox,
  splitBboxIntoTwoAlongLongSide,
  squareMetersToReadableFormat,
} from "./geo";
import { logger } from "./logger";
import { ApiResponse, Bbox, BenchItem } from "./types";

const BASE_URL = "http://manu-propria.nl/bankjes/map_data.json.php";

const DEFAULT_MAX_CALLS_PER_SECOND = 20;
const MIN_CALLS_PER_SECOND = 0.1;
const DEFAULT_MAX_SPLIT_DEPTH = 40;

let nextRequestTimestamp = 0;

function getMaxCallsPerSecond(): number {
  const processRef = (
    globalThis as {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process;

  const rawValue = processRef?.env?.API_MAX_CALLS_PER_SECOND;
  const parsed = Number(rawValue);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MAX_CALLS_PER_SECOND;
  }

  return Math.max(parsed, MIN_CALLS_PER_SECOND);
}

function getMaxSplitDepth(): number {
  const processRef = (
    globalThis as {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process;

  const rawValue = processRef?.env?.API_MAX_SPLIT_DEPTH;
  const parsed = Number(rawValue);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_MAX_SPLIT_DEPTH;
  }

  return Math.floor(parsed);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function throttleApiCall(): Promise<void> {
  const callsPerSecond = getMaxCallsPerSecond();
  const intervalMs = 1000 / callsPerSecond;

  const now = Date.now();
  if (now < nextRequestTimestamp) {
    await sleep(nextRequestTimestamp - now);
  }

  const afterWait = Date.now();
  nextRequestTimestamp = afterWait + intervalMs;
}

export async function fetchMapDataByBbox(bbox: Bbox): Promise<ApiResponse> {
  await throttleApiCall();

  const params = new URLSearchParams({
    north: String(bbox.north),
    east: String(bbox.east),
    west: String(bbox.west),
    south: String(bbox.south),
  });

  const response = await fetch(`${BASE_URL}?${params.toString()}`);

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  return (await response.json()) as ApiResponse;
}

export interface RecursiveFetchStats {
  requests: number;
  leafBboxes: number;
  fetchedItems: number;
}

export type LeafItemsHandler = (
  items: BenchItem[],
  bbox: Bbox,
  depth: number,
) => void | Promise<void>;

function formatBbox(bbox: Bbox): string {
  return `N:${bbox.north.toFixed(5)} E:${bbox.east.toFixed(5)} W:${bbox.west.toFixed(5)} S:${bbox.south.toFixed(5)}`;
}

export async function fetchBenchItemsByBboxRecursive(
  bbox: Bbox,
  maxItemsPerRequest = 100,
  onLeafItems?: LeafItemsHandler,
  depth = 0,
  maxDepth = getMaxSplitDepth(),
  stats: RecursiveFetchStats = { requests: 0, leafBboxes: 0, fetchedItems: 0 },
): Promise<RecursiveFetchStats> {
  const result = await fetchMapDataByBbox(bbox);
  stats.requests += 1;

  const areaReadable = squareMetersToReadableFormat(
    getSquareMetersOfBbox(bbox),
  );
  const prefix = "  ".repeat(depth);

  logger.info(
    `${prefix}bbox ${formatBbox(bbox)} (${areaReadable}) -> ${result.data.count} features`,
  );

  if (result.data.count <= maxItemsPerRequest) {
    stats.leafBboxes += 1;
    stats.fetchedItems += result.data.items.length;

    logger.success(
      `${prefix}opslaan: ${result.data.items.length} features (leaf bbox)`,
    );

    if (onLeafItems) {
      await onLeafItems(result.data.items, bbox, depth);
    }

    return stats;
  }

  if (depth >= maxDepth) {
    throw new Error(
      `Max recursion depth (${maxDepth}) reached while splitting bbox with count=${result.data.count}. ` +
        "Increase API_MAX_SPLIT_DEPTH in your .env.",
    );
  }

  const latSpan = bbox.north - bbox.south;
  const lonSpan = bbox.east - bbox.west;
  if (latSpan <= 1e-10 || lonSpan <= 1e-10) {
    throw new Error(
      `Bbox cannot be split further but count is still ${result.data.count}.`,
    );
  }

  const [firstHalf, secondHalf] = splitBboxIntoTwoAlongLongSide(bbox);

  logger.warn(
    `${prefix}splitten: ${result.data.count} > ${maxItemsPerRequest}; bbox wordt opgesplitst`,
  );

  // Depth-first traversal keeps memory usage low by handling one branch at a time.
  await fetchBenchItemsByBboxRecursive(
    firstHalf,
    maxItemsPerRequest,
    onLeafItems,
    depth + 1,
    maxDepth,
    stats,
  );
  await fetchBenchItemsByBboxRecursive(
    secondHalf,
    maxItemsPerRequest,
    onLeafItems,
    depth + 1,
    maxDepth,
    stats,
  );

  return stats;
}

export async function fetchAllBenchItemsByBboxRecursive(
  bbox: Bbox,
  maxItemsPerRequest = 100,
): Promise<BenchItem[]> {
  const allItems: BenchItem[] = [];

  await fetchBenchItemsByBboxRecursive(bbox, maxItemsPerRequest, (items) => {
    allItems.push(...items);
  });

  return allItems;
}
