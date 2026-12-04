export interface BenchItem {
  idx: number;
  id: number;
  bench_type: number;
  recent_updated: number;
  lat: number;
  lon: number;
  town: string;
  address: string;
  rating: number;
}

export interface Bbox {
  north: number;
  east: number;
  west: number;
  south: number;
}

export interface MapData {
  type: string;
  count: number;
  items: BenchItem[];
}

export interface ApiResponse {
  data: MapData;
}
