import { Bbox } from "./types";

export function splitBboxIntoTwo(
  bbox: Bbox,
  orientation: "horizontal" | "vertical",
): [Bbox, Bbox] {
  if (orientation === "horizontal") {
    const midLat = (bbox.north + bbox.south) / 2;
    return [
      {
        north: bbox.north,
        east: bbox.east,
        west: bbox.west,
        south: midLat,
      },
      {
        north: midLat,
        east: bbox.east,
        west: bbox.west,
        south: bbox.south,
      },
    ];
  }

  const midLng = (bbox.east + bbox.west) / 2;
  return [
    {
      north: bbox.north,
      east: midLng,
      west: bbox.west,
      south: bbox.south,
    },
    {
      north: bbox.north,
      east: bbox.east,
      west: midLng,
      south: bbox.south,
    },
  ];
}

export function splitBboxIntoTwoAlongLongSide(bbox: Bbox): [Bbox, Bbox] {
  const latSpan = bbox.north - bbox.south;
  const lonSpan = bbox.east - bbox.west;

  // Correct longitude span by latitude to better approximate real width.
  const midLat = (bbox.north + bbox.south) / 2;
  const width = lonSpan * Math.cos((midLat * Math.PI) / 180);
  const height = latSpan;

  if (width >= height) {
    return splitBboxIntoTwo(bbox, "vertical");
  }

  return splitBboxIntoTwo(bbox, "horizontal");
}

export function getSquareMetersOfBbox(bbox: Bbox): number {
  const latSpan = bbox.north - bbox.south;
  const lonSpan = bbox.east - bbox.west;

  const midLat = (bbox.north + bbox.south) / 2;
  const width = lonSpan * Math.cos((midLat * Math.PI) / 180);
  const height = latSpan;

  // Approximate area in square meters assuming 1 degree latitude ~ 111,320 meters.
  const metersPerDegree = 111_320;
  return width * metersPerDegree * height * metersPerDegree;
}

export function squareMetersToReadableFormat(squareMeters: number): string {
  if (squareMeters >= 1_000_000) {
    return `${(squareMeters / 1_000_000).toFixed(2)} km²`;
  }
  return `${squareMeters.toFixed(2)} m²`;
}
