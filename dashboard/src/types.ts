export interface DataRecord {
  JNAME: string;
  [key: string]: unknown; // dynamic attributes
}

export interface ConsolidatedRecord {
  JNAME: string;
  [key: string]: unknown;
}

export interface CutoutRecord {
  JNAME: string;
  survey: string;
  band: string;
  processing?: string;
  is_rgb?: boolean;
  file_path: string;
}
