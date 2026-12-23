export interface CategoryRef {
  id: number;
  label: string;
  family: string;
  usage: number;
}
export interface StateRef {
  id: number;
  label: string;
  isFinal: boolean;
  locked: boolean;
  usage: number;
}
export interface LocationRef {
  id: number;
  name: string;
  type: string;
  parentId: number | null;
  usage: number;
  children: number;
}

export interface References {
  categories: CategoryRef[];
  states: StateRef[];
  locations: LocationRef[];
  families: string[];
}

export const LOCATION_TYPE_LABELS: Record<string, string> = {
  site: 'Site',
  batiment: 'Bâtiment',
  local: 'Local',
};
